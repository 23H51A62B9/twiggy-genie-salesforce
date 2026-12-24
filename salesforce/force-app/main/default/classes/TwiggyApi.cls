// The Salesforce OAuth principal is the gateway. End-user identity is independent.
@RestResource(urlMapping='/twiggy/v1/*')
global with sharing class TwiggyApi {
    // Salesforce removes /services/apexrest before dispatching to Apex.
    private static final String ROOT = '/twiggy/v1/';
    private static final Set<String> TOOLS = new Set<String>{
        'search_restaurants','get_menu','add_to_cart','view_cart',
        'preview_order','place_order','track_order','cancel_order'
    };
    private static final Set<String> PROFILE_FIELDS = new Set<String>{
        'city','diet','allergens','lat','lng','budget'
    };
    public class Profile {
        public String city, diet;
        public List<String> allergens;
        public Decimal lat, lng;
        public Integer budget;
    }
    private class BadRequestException extends Exception {}
    private class DuplicateAccountException extends Exception {}
    private class MissingSessionException extends Exception {}
    private class UnknownRouteException extends Exception {}

    @HttpPost
    global static void post() {
        RestResponse response = RestContext.response;
        response.addHeader('Content-Type', 'application/json');
        response.addHeader('Cache-Control', 'no-store');
        if (!FeatureManagement.checkPermission('Twiggy_Integration')) {
            fail(403,'FORBIDDEN');
            return;
        }
        // A caught exception must not commit a partially placed order or consumed approval.
        Savepoint checkpoint = Database.setSavepoint();
        try {
            Object result = dispatch(RestContext.request);
            response.responseBody = Blob.valueOf(JSON.serialize(result));
            response.statusCode = 200;
        } catch (Exception ex) {
            Database.rollback(checkpoint);
            if (ex instanceof MissingSessionException) {
                fail(401,'UNAUTHORIZED');
            } else if (ex instanceof DuplicateAccountException) {
                fail(409,'EMAIL_ALREADY_EXISTS');
            } else if (ex instanceof UnknownRouteException) {
                fail(404,'NOT_FOUND');
            } else if (ex instanceof TwiggyCatalog.UnavailableException) {
                fail(404,'UNAVAILABLE');
            } else if (ex instanceof TwiggyCommerce.RejectedException) {
                String code = ex.getMessage();
                fail(400, Pattern.matches('[A-Z_]{1,64}',code) ? code : 'REJECTED');
            } else if (ex instanceof BadRequestException || ex instanceof System.JSONException
                    || ex instanceof TwiggyCatalog.InvalidInputException) {
                fail(400,'INVALID_INPUT');
            } else {
                fail(500,'INTERNAL_ERROR');
            }
        } finally {
            Database.releaseSavepoint(checkpoint);
        }
    }

    private static void fail(Integer status, String code) {
        RestContext.response.statusCode = status;
        RestContext.response.responseBody = Blob.valueOf(JSON.serialize(new Map<String,String>{'error'=>code}));
    }

    private static Object dispatch(RestRequest req) {
        if (!req.requestURI.startsWith(ROOT)) throw new UnknownRouteException();
        String route = req.requestURI.substring(ROOT.length());
        if ((req.params != null && !req.params.isEmpty()) || req.requestBody == null || req.requestBody.size() > 16384) {
            throw new BadRequestException();
        }
        String body = req.requestBody.toString();
        if ('eval/token'.equals(route)) {
            return issue(new Twiggy_Account__c(Profile__c=JSON.serialize(parseProfile(body))));
        }
        if ('signup'.equals(route) || 'login'.equals(route)) return credentials(body,route == 'signup');
        Twiggy_Account__c owner = authenticate(req);
        Profile profile = (Profile)JSON.deserializeStrict(owner.Profile__c,Profile.class);
        if ('profile/update'.equals(route)) {
            Map<String,Object> fields = (Map<String,Object>)JSON.deserializeUntyped(body);
            Object address = fields.remove('address');
            if (!(address instanceof String) || String.isBlank((String)address) || ((String)address).length()>255)
                throw new BadRequestException();
            Profile changed = parseProfile(JSON.serialize(fields));
            owner.Address__c = ((String)address).trim();
            owner.Profile__c = JSON.serialize(changed);
            owner.Approval__c = null;
            // Reprice before saving. An incompatible cart must be cleared explicitly.
            TwiggyCommerce.run(owner,changed,'view_cart','{}');
            TwiggyCommerce.invalidateBudget(owner);
            update as user owner;
            return new Map<String,Boolean>{'saved'=>true};
        }
        if ('profile'.equals(route) || 'logout'.equals(route) || 'history'.equals(route)) {
            Object input = JSON.deserializeUntyped(body);
            if (!(input instanceof Map<String,Object>) || !((Map<String,Object>)input).isEmpty()) {
                throw new BadRequestException();
            }
            if (route=='logout') {
                owner.Expires__c = System.now().addSeconds(-1);
                owner.Approval__c = null;
                update as user owner;
                return new Map<String,Boolean>{'signedOut'=>true};
            }
            if (route=='history') return TwiggyCommerce.history(owner.Id);
            Map<String,Object> result = (Map<String,Object>)JSON.deserializeUntyped(owner.Profile__c);
            if (owner.Address__c != null) result.put('address',owner.Address__c);
            return result;
        }
        if (!route.startsWith('tools/')) throw new UnknownRouteException();
        String action = route.substring(6);
        if (!TOOLS.contains(action)) throw new UnknownRouteException();
        return TwiggyCommerce.run(owner,profile,action,body);
    }

    private static Profile parseProfile(String body) {
        // Reject duplicate or case-variant fields before typed deserialization.
        JSONParser parser = JSON.createParser(body);
        Set<String> names = new Set<String>();
        while (parser.nextToken() != null) {
            if (parser.getCurrentToken() == JSONToken.FIELD_NAME) {
                String key = parser.getText();
                if (!PROFILE_FIELDS.contains(key) || !names.add(key)) throw new BadRequestException();
                JSONToken kind = parser.nextToken();
                if (key == 'allergens') {
                    if (kind != JSONToken.START_ARRAY) throw new BadRequestException();
                    while (parser.nextToken() != JSONToken.END_ARRAY) {
                        if (parser.getCurrentToken() != JSONToken.VALUE_STRING) throw new BadRequestException();
                    }
                } else if (key == 'city' || key == 'diet') {
                    if (kind != JSONToken.VALUE_STRING) throw new BadRequestException();
                } else if (kind != JSONToken.VALUE_NUMBER_INT &&
                        (key == 'budget' || kind != JSONToken.VALUE_NUMBER_FLOAT)) {
                    throw new BadRequestException();
                }
            }
        }
        if (!names.containsAll(new Set<String>{'city','diet','allergens'})) throw new BadRequestException();
        Profile p = (Profile)JSON.deserializeStrict(body,Profile.class);
        if (p == null || (p.budget != null && p.budget < 0)) throw new BadRequestException();
        // Keep city, diet, coordinate and allergy validation in one place.
        TwiggyCatalog checked = new TwiggyCatalog(p.city,p.diet,p.allergens,p.lat,p.lng);
        return p;
    }

    private static String digest(String token) {
        return EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',Blob.valueOf(token)));
    }

    // Only the OAuth integration may submit a gateway-derived scrypt key.
    private static Object credentials(String body, Boolean registering) {
        JSONParser parser = JSON.createParser(body);
        Set<String> keys = new Set<String>();
        while (parser.nextToken() != null) {
            if (parser.getCurrentToken() == JSONToken.FIELD_NAME && !keys.add(parser.getText())) {
                throw new BadRequestException();
            }
        }
        Object raw = JSON.deserializeUntyped(body);
        if (!(raw instanceof Map<String,Object>)) throw new BadRequestException();
        Map<String,Object> args = (Map<String,Object>)raw;
        Object identifier = args.remove('email'), secret = args.remove('passwordKey');
        if (!(identifier instanceof String) || !(secret instanceof String)) throw new BadRequestException();
        String email = ((String)identifier).toLowerCase();
        String derived = (String)secret;
        if (email.length() > 254 || !Pattern.matches('[a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,}',email)
                || !Pattern.matches('[0-9a-f]{64}',derived)) throw new BadRequestException();
        if (registering) {
            Object address = args.remove('address');
            if (!(address instanceof String) || String.isBlank((String)address) || ((String)address).length() > 255) {
                throw new BadRequestException();
            }
            Profile p = parseProfile(JSON.serialize(args));
            String salt = EncodingUtil.convertToHex(Crypto.generateAesKey(256));
            return issue(new Twiggy_Account__c(Email__c=email, Address__c=((String)address).trim(),
                Profile__c=JSON.serialize(p), PasswordHash__c=salt + digest(salt + derived)));
        }
        if (!args.isEmpty()) throw new BadRequestException();
        List<Twiggy_Account__c> rows = [
            SELECT Id, PasswordHash__c FROM Twiggy_Account__c WHERE Email__c = :email
            WITH USER_MODE LIMIT 1 FOR UPDATE
        ];
        if (rows.isEmpty() || rows[0].PasswordHash__c == null || rows[0].PasswordHash__c.length() != 128) {
            throw new MissingSessionException();
        }
        String stored = rows[0].PasswordHash__c;
        String candidate = digest(stored.substring(0,64) + derived);
        // Always compare all 64 hex characters, including after the first mismatch.
        Integer difference = 0;
        for (Integer i = 0; i < 64; i++) {
            difference = difference | (stored.charAt(64 + i) ^ candidate.charAt(i));
        }
        if (difference != 0) throw new MissingSessionException();
        return issue(new Twiggy_Account__c(Id=rows[0].Id));
    }

    private static Object issue(Twiggy_Account__c owner) {
        String token = EncodingUtil.convertToHex(Crypto.generateAesKey(256)).toLowerCase();
        owner.TokenHash__c = digest(token);
        owner.Expires__c = System.now().addHours(1);
        owner.Approval__c = null;
        if (owner.Id == null) {
            try {
                insert as user owner;
            } catch (DmlException ex) {
                if (ex.getDmlStatusCode(0) == 'DUPLICATE_VALUE') throw new DuplicateAccountException();
                throw ex;
            }
        } else {
            update as user owner;
        }
        return new Map<String,Object>{'token'=>token,'expiresAt'=>owner.Expires__c};
    }

    private static Twiggy_Account__c authenticate(RestRequest req) {
        String token;
        for (String key : req.headers.keySet()) {
            if (key.equalsIgnoreCase('X-Twiggy-User-Token')) {
                if (token != null) throw new MissingSessionException();
                token = req.headers.get(key);
            }
        }
        if (token == null || token.length() != 64 || !Pattern.matches('[0-9a-f]{64}',token)) {
            throw new MissingSessionException();
        }
        String fingerprint = digest(token);
        List<Twiggy_Account__c> rows = [
            SELECT Id, Address__c, Profile__c, Cart__c, Approval__c, Expires__c
            FROM Twiggy_Account__c WHERE TokenHash__c = :fingerprint
            WITH USER_MODE LIMIT 1 FOR UPDATE
        ];
        if (rows.isEmpty() || rows[0].Expires__c == null || rows[0].Expires__c <= System.now()) {
            throw new MissingSessionException();
        }
        return rows[0];
    }
}
