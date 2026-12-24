@IsTest
public class TwiggyApiTest {
    private static final String VALID = '{"city":"Delhi","diet":"eggetarian","allergens":["egg"]}';

    private static String gatewayUsername() {
        return 'twiggy.' + UserInfo.getOrganizationId() + '.gateway@example.invalid';
    }

    // A separate test principal ensures Salesforce resolves the assigned permission
    // set in a fresh user context. No changes to the deploying user's access.
    @TestSetup static void setupGateway() {
        createGateway();
    }

    public static void createGateway() {
        User gateway = new User(
            Username=gatewayUsername(), Email='gateway@example.invalid', Alias='twgtest',
            LastName='Twiggy Test', ProfileId=UserInfo.getProfileId(),
            TimeZoneSidKey='Asia/Kolkata', LocaleSidKey='en_US',
            EmailEncodingKey='UTF-8', LanguageLocaleKey='en_US'
        );
        insert as system gateway;
        PermissionSet accessSet = [SELECT Id FROM PermissionSet WHERE Name='Twiggy_Integration' WITH SYSTEM_MODE LIMIT 1];
        PermissionSetAssignment assignment = new PermissionSetAssignment(
            AssigneeId=gateway.Id, PermissionSetId=accessSet.Id);
        insert as system assignment;
    }

    public static User gatewayUser() {
        String username = gatewayUsername();
        return [SELECT Id FROM User WHERE Username=:username WITH SYSTEM_MODE LIMIT 1];
    }

    private static Map<String,Object> request(String route, String body, String bearer, Integer expected) {
        RestRequest req = new RestRequest();
        req.requestURI = '/twiggy/v1/' + route;
        req.httpMethod = 'POST';
        req.requestBody = Blob.valueOf(body);
        if (bearer != null) req.addHeader('X-Twiggy-User-Token', bearer);
        RestContext.request = req;
        RestContext.response = new RestResponse();
        TwiggyApi.post();
        RestResponse res = RestContext.response;
        Assert.areEqual(expected, res.statusCode);
        Assert.areEqual('no-store', res.headers.get('Cache-Control'));
        String payload = res.responseBody.toString();
        if (bearer != null) Assert.isFalse(payload.contains(bearer));
        Map<String,Object> data = (Map<String,Object>)JSON.deserializeUntyped(payload);
        if (expected != 200) Assert.areEqual(new Set<String>{'error'}, data.keySet());
        return data;
    }

    @IsTest static void distinctOpaqueSessionsAndProfiles() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Map<String,Object> issued = request('eval/token', VALID, null, 200);
            Assert.areEqual(new Set<String>{'token','expiresAt'}, issued.keySet());
            String a = (String)issued.get('token');
            String b = (String)request('eval/token',
                '{"city":"Pune","diet":"veg","allergens":[],"budget":400,"lat":18.5,"lng":73.8}',
                null, 200).get('token');
            Assert.isTrue(Pattern.matches('[0-9a-f]{64}', a));
            Assert.isFalse(a.equals(b));
            Assert.areEqual('Delhi', request('profile','{}',a,200).get('city'));
            Assert.areEqual('Pune', request('profile','{}',b,200).get('city'));
            Assert.areEqual(2, [SELECT COUNT() FROM Twiggy_Account__c]);
            for (Twiggy_Account__c row : [SELECT TokenHash__c, Expires__c FROM Twiggy_Account__c]) {
                Assert.isFalse(row.TokenHash__c.equals(a) || row.TokenHash__c.equals(b));
                Assert.isTrue(row.Expires__c > System.now());
            }
        }
    }

    @IsTest static void rejectUnknownAndExpiredSessions() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            String bearer = (String)request('eval/token',VALID,null,200).get('token');
            request('profile','{}',null,401);
            request('tools/view_cart','{}','invalid-synthetic',401);
            request('profile','{}','0'.repeat(64),401);
            request('profile','{"userId":"other"}',bearer,400);
            request('tools/approve','{}',bearer,404);
            Twiggy_Account__c row = [SELECT Id FROM Twiggy_Account__c LIMIT 1];
            row.Expires__c = System.now().addSeconds(-1);
            update row;
            request('profile','{}',bearer,401);
            request('tools/view_cart','{}',bearer,401);
            request('approve','{}',bearer,401);
        }
    }

    @IsTest static void apiRejectsEggAndIsolatesCart() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            String a = (String)request('eval/token',VALID,null,200).get('token');
            String b = (String)request('eval/token',VALID,null,200).get('token');
            String egg = '{"restaurantId":"R003","dishId":"D0056","quantity":1}';
            request('tools/add_to_cart',egg,a,400);
            request('tools/add_to_cart',egg.replace('D0056','D0051'),a,200);
            Assert.areEqual(0,request('tools/view_cart','{}',b,200).get('total'));
            Map<String,Object> preview = request('tools/preview_order','{}',a,200);
            String placement = JSON.serialize(new Map<String,Object>{
                'confirmation_id'=>preview.get('confirmation_id')
            });
            request('tools/place_order',placement,b,400);
            request('tools/place_order',placement,a,200);
            request('tools/place_order',placement,a,400);
            Assert.areEqual(1,[SELECT COUNT() FROM Twiggy_Order__c]);
        }
    }

    @IsTest static void menuSearchAndClosedCartAreServerControlled() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            String bearer = (String)request('eval/token',
                '{"city":"Bengaluru","diet":"veg","allergens":[]}',null,200).get('token');
            Map<String,Object> found = request('tools/search_restaurants',
                '{"query":"Chaat Hub 1","filters":{"cuisine":"South Indian","minRestaurantRating":4.7}}',bearer,200);
            Assert.areEqual(1,((List<Object>)found.get('restaurants')).size());
            Map<String,Object> menu = request('tools/get_menu',
                '{"restaurantId":"R001","filters":{"diet":"nonveg","vegType":"nonveg"}}',bearer,200);
            Assert.isTrue(((List<Object>)menu.get('dishes')).isEmpty());
            request('tools/get_menu','{"restaurantId":"R013"}',bearer,404);
            request('tools/add_to_cart','{"restaurantId":"R013","dishId":"D0301","quantity":1}',bearer,400);
            request('tools/add_to_cart','{"restaurantId":"R001","dishId":"D0002","quantity":1}',bearer,400);
            request('tools/add_to_cart','{"restaurantId":"R001","dishId":"D0001","quantity":1,"price":1}',bearer,400);
            Assert.areEqual(0,request('tools/view_cart','{}',bearer,200).get('total'));
        }
    }

    @IsTest static void rejectMalformedSignupWithoutWriting() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            for (String body : new List<String>{
                'null','[]','{','{}',
                '{"city":"Delhi","diet":"veg"}',
                '{"city":"Delhi","diet":"veg","allergens":null}',
                '{"city":"Delhi","diet":"veg","allergens":["unknown"]}',
                '{"city":"Delhi","diet":"veg","allergens":[],"lat":1}',
                '{"city":"Delhi","diet":"veg","allergens":[],"budget":-1}',
                '{"city":"Delhi","diet":"veg","allergens":[],"price":0}',
                '{"city":"Delhi","diet":"veg","diet":"nonveg","allergens":[]}'
            }) {
                request('eval/token',body,null,400);
            }
            Assert.areEqual(0,[SELECT COUNT() FROM Twiggy_Account__c]);
        }
    }

    @IsTest static void persistentLogin() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            String login = '{"email":"Test@example.invalid","passwordKey":"' + 'a'.repeat(64) + '"}';
            String signup = login.replace('}',',"address":"12 Test Road","city":"Pune","diet":"veg","allergens":[]}');
            request('signup',login,null,400);
            String first = (String)request('signup',signup,null,200).get('token');
            Map<String,Object> dup = request('signup',signup.toLowerCase().replace('pune','Pune').replace('passwordkey','passwordKey'),null,409);
            Assert.areEqual('EMAIL_ALREADY_EXISTS', dup.get('error'));
            request('tools/add_to_cart','{"restaurantId":"R023","dishId":"D0558","quantity":1}',first,200);
            request('login',login.replace('aaaa','bbbb'),null,401);
            request('login',login.replace('Test','Other'),null,401);
            String second = (String)request('login',login.replace('Test','test'),null,200).get('token');
            request('profile','{}',first,401);
            Map<String,Object> p = request('profile','{}',second,200);
            Assert.areEqual('12 Test Road',p.get('address'));
            Assert.isFalse(p.containsKey('passwordKey'));
            Assert.areEqual(100,request('tools/view_cart','{}',second,200).get('total'));
            Assert.areEqual(1,[SELECT COUNT() FROM Twiggy_Account__c]);
        }
    }
    @IsTest static void profileLogoutAndPuneSearch() {
        System.runAs(gatewayUser()) {
            String t = (String)request('eval/token',VALID,null,200).get('token');
            request('profile/update','{"address":"Test Lane","city":"Pune","diet":"veg","allergens":[],"budget":150}',t,200);
            Assert.areEqual('Test Lane',request('profile','{}',t,200).get('address'));
            Assert.isTrue(JSON.serialize(request('tools/search_restaurants','{"query":"Peanut Chikki Large","filters":{"maxPrice":150}}',t,200)).contains('R023'));
            request('profile/update','{"address":" ","city":"Pune","diet":"veg","allergens":[]}',t,400);
            request('history','{}',t,200);
            request('logout','{}',t,200);
            request('profile','{}',t,401);
        }
    }
}
