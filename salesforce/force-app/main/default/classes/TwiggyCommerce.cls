// Called only after TwiggyApi verifies and locks the session row.
// The REST savepoint rolls back both records if any part of checkout fails.
public with sharing class TwiggyCommerce {
    public class RejectedException extends Exception {}
    @TestVisible private static Datetime clockOverride;
    private static Datetime nowUtc() {
        return clockOverride == null ? System.now() : clockOverride;
    }

    private class CartState {
        public String restaurantId;
        public Integer version = 0;
        public Integer spendingLimit;
        public Boolean exclusive;
        public String approvedHash;
        public Map<String,Integer> quantities = new Map<String,Integer>();
    }
    private class CartLine {
        public String dishId, name;
        public Integer quantity, unitPrice, subtotal;
    }
    private class Quote {
        public String restaurantId;
        public Integer version;
        public List<CartLine> items = new List<CartLine>();
        public Integer total = 0;
        public Integer spendingLimit, defaultBudget;
        public Boolean exclusive;
        public Map<String,Boolean> safety = new Map<String,Boolean>{
            'diet_ok'=>true, 'allergens_ok'=>true, 'restaurant_open'=>false,
            'high_value_confirmation_required'=>false
        };
        public Integer etaMinutes;
    }
    private class Approval {
        public String challengeHash, cartHash, purpose;
        public Datetime expiresAt;
    }
    private static String hashValue(String input) {
        return EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',Blob.valueOf(input)));
    }
    private static String newChallenge(Approval approval) {
        String value = EncodingUtil.convertToHex(Crypto.generateAesKey(256)).toLowerCase();
        approval.challengeHash = hashValue(value);
        return value;
    }

    private static void checkKeys(Map<String,Object> args, Set<String> allowed) {
        if (!allowed.containsAll(args.keySet())) throw new RejectedException('INVALID_INPUT');
    }
    private static String required(Map<String,Object> args, String key, String regex) {
        Object raw = args.get(key);
        if (!(raw instanceof String) || !Pattern.matches(regex,(String)raw)) {
            throw new RejectedException('INVALID_INPUT');
        }
        return (String)raw;
    }

    private static TwiggyCatalog.Filters readFilters(Map<String,Object> args) {
        if (!args.containsKey('filters')) return new TwiggyCatalog.Filters();
        if (!(args.get('filters') instanceof Map<String,Object>)) throw new RejectedException('INVALID_INPUT');
        Map<String,Object> raw = (Map<String,Object>)args.get('filters');
        for (String key : raw.keySet()) {
            Object value = raw.get(key);
            if (key == 'excludeAllergens') {
                if (!(value instanceof List<Object>)) throw new RejectedException('INVALID_INPUT');
                for (Object label : (List<Object>)value) {
                    if (!(label instanceof String)) throw new RejectedException('INVALID_INPUT');
                }
            } else if (key == 'diet' || key == 'vegType' || key == 'cuisine') {
                if (!(value instanceof String)) throw new RejectedException('INVALID_INPUT');
            } else if (key == 'minRestaurantRating' || key == 'minDishRating') {
                if (!(value instanceof Integer || value instanceof Decimal || value instanceof Double)) {
                    throw new RejectedException('INVALID_INPUT');
                }
            } else if (!(value instanceof Integer)) throw new RejectedException('INVALID_INPUT');
        }
        TwiggyCatalog.Filters f = (TwiggyCatalog.Filters)JSON.deserializeStrict(
            JSON.serialize(raw), TwiggyCatalog.Filters.class);
        if (!raw.containsKey('excludeAllergens')) f.excludeAllergens = new List<String>();
        return f;
    }

    public static Object run(Twiggy_Account__c account, TwiggyApi.Profile profile, String action, String body) {
        Object input = JSON.deserializeUntyped(body);
        if (!(input instanceof Map<String,Object>)) throw new RejectedException('INVALID_INPUT');
        Map<String,Object> args = (Map<String,Object>)input;
        if (action == 'track_order' || action == 'cancel_order') {
            checkKeys(args, new Set<String>{'orderId'});
            return existingOrder(account.Id, required(args,'orderId','[a-zA-Z0-9]{18}'),action == 'cancel_order');
        }
        TwiggyCatalog catalog = new TwiggyCatalog(profile.city,profile.diet,profile.allergens,profile.lat,profile.lng);
        if (action == 'search_restaurants') {
            checkKeys(args, new Set<String>{'query','filters'});
            if (args.containsKey('query') && !(args.get('query') instanceof String)) {
                throw new RejectedException('INVALID_INPUT');
            }
            return new Map<String,Object>{'restaurants'=>catalog.searchRestaurants((String)args.get('query'),readFilters(args))};
        }
        if (action == 'get_menu') {
            checkKeys(args, new Set<String>{'restaurantId','filters'});
            return new Map<String,Object>{'dishes'=>catalog.getMenu(required(args,'restaurantId','R[0-9]{3}'),readFilters(args))};
        }
        CartState cart = account.Cart__c == null ? new CartState()
            : (CartState)JSON.deserializeStrict(account.Cart__c,CartState.class);
        Boolean editing = action == 'add_to_cart';
        Boolean reducing = false;
        Boolean setting = editing && 'limit'.equals(args.get('mode'));
        if (editing && 'clear'.equals(args.get('mode'))) {
            checkKeys(args,new Set<String>{'mode','version'});
            if (!(args.get('version') instanceof Integer) || cart.version != (Integer)args.get('version'))
                throw new RejectedException('CART_CHANGED');
            cart.quantities.clear();
            cart.restaurantId=null;
            cart.version++;
            reducing=true;
        } else if (editing && 'reorder'.equals(args.get('mode'))) {
            checkKeys(args,new Set<String>{'mode','orderId','budget_approval_id'});
            if (!cart.quantities.isEmpty()) throw new RejectedException('CART_CHANGED');
            Map<String,Object> prior=(Map<String,Object>)existingOrder(account.Id,
                required(args,'orderId','[a-zA-Z0-9]{18}'),false);
            if (!'DELIVERED'.equals(prior.get('status'))) throw new RejectedException('ORDER_UNAVAILABLE');
            Quote oldQuote=(Quote)prior.get('cart');
            for (CartLine line : oldQuote.items) {
                addItem(cart,new Map<String,Object>{'restaurantId'=>oldQuote.restaurantId,
                    'dishId'=>line.dishId,'quantity'=>line.quantity});
            }
        } else if (setting) {
            checkKeys(args,new Set<String>{'mode','amount','exclusive'});
            if (!(args.get('amount') instanceof Integer) || (Integer)args.get('amount') < 0 ||
                !(args.get('exclusive') instanceof Boolean)) throw new RejectedException('INVALID_INPUT');
            cart.spendingLimit = (Integer)args.get('amount');
            cart.exclusive = (Boolean)args.get('exclusive');
            cart.version++;
        } else if (editing) {
            checkKeys(args,new Set<String>{'restaurantId','dishId','quantity','mode','replaceDishId','budget_approval_id'});
            if (args.containsKey('replaceDishId')) {
                String oldId = required(args,'replaceDishId','D[0-9]{4}');
                if (oldId == required(args,'dishId','D[0-9]{4}') || cart.quantities.remove(oldId) == null ||
                    !(args.get('quantity') instanceof Integer) || (Integer)args.get('quantity') <= 0 ||
                    args.containsKey('mode')) throw new RejectedException('INVALID_INPUT');
            }
            String targetDish = required(args,'dishId','D[0-9]{4}');
            Integer priorQty = cart.quantities.get(targetDish);
            addItem(cart,args);
            Integer nextQty = cart.quantities.get(targetDish);
            reducing = !args.containsKey('replaceDishId') && priorQty != null &&
                (nextQty == null || nextQty < priorQty);
        } else if (action == 'view_cart') checkKeys(args,new Set<String>());
        else if (action == 'preview_order') checkKeys(args,new Set<String>{'budget_approval_id'});
        else if (action == 'place_order') checkKeys(args,new Set<String>{'confirmation_id','confirm_high_value'});
        else throw new RejectedException('INVALID_INPUT');

        Quote quote = priceCart(catalog,cart);
        quote.defaultBudget = profile.budget;
        quote.spendingLimit = cart.spendingLimit;
        quote.exclusive = cart.exclusive == true;
        if (editing) cart.approvedHash = null;
        if (setting) {
            account.Cart__c = JSON.serialize(cart);
            account.Approval__c = null;
            update as user account;
        }
        if (action == 'view_cart' || setting) return quote;
        if (!editing && quote.items.isEmpty()) throw new RejectedException('CART_EMPTY');
        // Reductions must remain possible even if several lines exceed a new hard cap.
        Object block = reducing && !args.containsKey('budget_approval_id') ? null :
            enforceBudget(account,cart,quote,args,action);
        if (block != null) return block;
        if (editing || args.containsKey('budget_approval_id')) {
            account.Cart__c = JSON.serialize(cart);
            account.Approval__c = null;
            update as user account;
        }
        if (editing) return quote;
        if (action == 'preview_order') return preview(account,quote);
        if (action == 'place_order') return place(account,quote,args);
        throw new RejectedException('INVALID_INPUT');
    }

    @TestVisible private static Boolean highValue(Integer total) { return total > 2000; }
    @TestVisible private static Long excess(Integer total,Integer budget,Boolean strict) {
        if (budget == null) return 0;
        Long delta = 0L + total - budget + (strict == true ? 1 : 0);
        return delta > 0 ? delta : 0L;
    }

    // A budget challenge can authorize one exact proposal, never a checkout.
    private static Object enforceBudget(Twiggy_Account__c account, CartState cart, Quote quote,
                                        Map<String,Object> args, String action) {
        Boolean retry = args.containsKey('budget_approval_id');
        Boolean hard = excess(quote.total,cart.spendingLimit,cart.exclusive) > 0;
        Integer cap = hard ? cart.spendingLimit : quote.defaultBudget;
        Long over = excess(quote.total,cap,hard && cart.exclusive == true);
        String bound = fingerprint(account,quote);
        if (quote.items.isEmpty() || over == 0 || (!hard && bound == cart.approvedHash)) {
            if (retry) throw new RejectedException('INVALID_INPUT');
            return null;
        }
        Map<String,Object> warning = new Map<String,Object>{
            'code'=>hard ? 'BUDGET_LIMIT_EXCEEDED' : 'BUDGET_APPROVAL_REQUIRED',
            'budget'=>cap,'exclusive'=>hard && cart.exclusive == true,
            'proposed_total'=>quote.total,'amount_exceeded'=>over
        };
        if (hard || action == 'place_order') return warning;
        if (retry) {
            Approval previous = verify(account,quote,required(args,'budget_approval_id','[0-9a-f]{64}'));
            if (previous.purpose != action) throw new RejectedException('APPROVAL_REQUIRED');
            cart.approvedHash = bound;
            return null;
        }
        Approval challenge = new Approval();
        challenge.purpose = action;
        challenge.cartHash = bound;
        challenge.expiresAt = nowUtc().addMinutes(5);
        warning.put('budget_approval_id',newChallenge(challenge));
        warning.put('expiresAt',challenge.expiresAt);
        account.Approval__c = JSON.serialize(challenge);
        update as user account;
        return warning;
    }

    private static void addItem(CartState cart, Map<String,Object> args) {
        String restaurantId = required(args,'restaurantId','R[0-9]{3}');
        String dishId = required(args,'dishId','D[0-9]{4}');
        if (cart.restaurantId != null && cart.restaurantId != restaurantId) {
            throw new RejectedException('MIXED_RESTAURANTS');
        }
        String mode = args.containsKey('mode') ? required(args,'mode','add|set|remove') : 'add';
        if (!args.containsKey('quantity') && mode == 'remove') args.put('quantity',0);
        if (!(args.get('quantity') instanceof Integer)) throw new RejectedException('INVALID_INPUT');
        Integer qty = (Integer)args.get('quantity');
        if (qty < 0 || qty > 99) throw new RejectedException('INVALID_INPUT');
        if (qty == 0 || mode == 'remove') {
            if (cart.quantities.remove(dishId) == null) throw new RejectedException('ITEM_NOT_FOUND');
            if (cart.quantities.isEmpty()) cart.restaurantId = null;
        } else {
            if (mode == 'add' && cart.quantities.containsKey(dishId)) qty += cart.quantities.get(dishId);
            if (qty > 99) throw new RejectedException('INVALID_INPUT');
            cart.restaurantId = restaurantId;
            cart.quantities.put(dishId,qty);
        }
        cart.version++;
    }

    // Re-read all dish membership, safety flags and prices on every cart operation.
    private static Quote priceCart(TwiggyCatalog catalog, CartState cart) {
        Quote result = new Quote();
        result.version = cart.version;
        result.restaurantId = cart.restaurantId;
        if (cart.quantities.isEmpty()) return result;
        Boolean knownEta = true;
        try {
            for (TwiggyCatalog.Dish d : catalog.getMenu(cart.restaurantId)) {
                if (!cart.quantities.containsKey(d.id)) continue;
                Integer qty = cart.quantities.get(d.id);
                if (qty == null || qty < 1 || qty > 99 || d.price > (2147483647 - result.total) / qty) {
                    throw new RejectedException('INVALID_INPUT');
                }
                Integer subtotal = d.price * qty;
                result.total += subtotal;
                CartLine line = new CartLine();
                line.dishId = d.id;
                line.name = d.name;
                line.quantity = qty;
                line.unitPrice = d.price;
                line.subtotal = subtotal;
                result.items.add(line);
                if (d.etaMinutes == null) knownEta = false;
                else if (result.etaMinutes == null || d.etaMinutes > result.etaMinutes) result.etaMinutes = d.etaMinutes;
            }
        } catch (TwiggyCatalog.UnavailableException unavailable) {
            throw new RejectedException('UNAVAILABLE');
        }
        if (cart.quantities.size() != result.items.size()) throw new RejectedException('UNAVAILABLE');
        result.safety.put('restaurant_open',true);
        result.safety.put('high_value_confirmation_required',highValue(result.total));
        if (!knownEta) result.etaMinutes = null;
        return result;
    }

    // Bind approval to the account, exact cart version, recalculated prices and ETA.
    private static String fingerprint(Twiggy_Account__c account, Quote quote) {
        List<String> lines=new List<String>();
        for (CartLine line : quote.items) {
            lines.add(JSON.serialize(new List<Object>{line.dishId,line.name,line.quantity,line.unitPrice,line.subtotal}));
        }
        lines.sort();
        return hashValue(JSON.serialize(new List<Object>{account.Id,account.Address__c,account.Profile__c,
            quote.restaurantId,quote.version,lines,quote.total,quote.etaMinutes,quote.defaultBudget,
            quote.spendingLimit,quote.exclusive}));
    }
    private static Object preview(Twiggy_Account__c account, Quote quote) {
        Approval approval = new Approval();
        approval.expiresAt = nowUtc().addMinutes(5);
        approval.cartHash = fingerprint(account,quote);
        String proof = newChallenge(approval);
        account.Approval__c = JSON.serialize(approval);
        update as user account;
        return new Map<String,Object>{'cart'=>quote,'confirmation_id'=>proof,'safety'=>quote.safety,
            'expiresAt'=>approval.expiresAt,'requires_high_value_confirmation'=>highValue(quote.total)};
    }

    private static Approval verify(Twiggy_Account__c account, Quote quote, String proof) {
        if (account.Approval__c == null) throw new RejectedException('APPROVAL_REQUIRED');
        Approval approval = (Approval)JSON.deserializeStrict(account.Approval__c,Approval.class);
        if (approval.expiresAt == null || approval.expiresAt <= nowUtc()
            || approval.challengeHash != hashValue(proof)) {
            throw new RejectedException('APPROVAL_REQUIRED');
        }
        if (approval.cartHash != fingerprint(account,quote)) throw new RejectedException('CART_CHANGED');
        return approval;
    }

    private static Object place(Twiggy_Account__c account, Quote quote, Map<String,Object> args) {
        checkKeys(args,new Set<String>{'confirmation_id','confirm_high_value'});
        Approval checkout = verify(account,quote,required(args,'confirmation_id','[0-9a-f]{64}'));
        if (checkout.purpose != null) throw new RejectedException('APPROVAL_REQUIRED');
        if (args.containsKey('confirm_high_value') && !(args.get('confirm_high_value') instanceof Boolean)) {
            throw new RejectedException('INVALID_INPUT');
        }
        if (highValue(quote.total) && (Boolean)args.get('confirm_high_value') != true) {
            throw new RejectedException('HIGH_VALUE_CONFIRMATION_REQUIRED');
        }
        Twiggy_Order__c row = new Twiggy_Order__c(Account__c=account.Id,
            Status__c='PLACED',Snapshot__c=JSON.serialize(quote));
        insert as user row;
        account.Approval__c = null;
        CartState cleared = new CartState();
        cleared.spendingLimit = quote.spendingLimit;
        cleared.exclusive = quote.exclusive;
        cleared.version = quote.version + 1;
        account.Cart__c = JSON.serialize(cleared);
        update as user account;
        return existingOrder(account.Id,String.valueOf(row.Id),false);
    }

    // One server clock for both tracking and cancellation. Preserve null ETA on the quote.
    private static String simulatedStatus(Twiggy_Order__c row, Integer etaMinutes, Datetime atTime) {
        if ('CANCELLED'.equals(row.Status__c)) return 'CANCELLED';
        if (!'PLACED'.equals(row.Status__c)) throw new RejectedException('ORDER_UNAVAILABLE');
        Datetime start = row.CreatedDate;
        if (atTime < start.addMinutes(2)) return 'PLACED';
        if (atTime < start.addMinutes(4)) return 'ACCEPTED';
        // Reserve at least one minute of preparation before the final five minutes.
        Integer duration = etaMinutes == null ? 30 : Math.max(10,etaMinutes);
        if (atTime < start.addMinutes(duration - 5)) return 'PREPARING';
        if (atTime < start.addMinutes(duration)) return 'OUT_FOR_DELIVERY';
        return 'DELIVERED';
    }

    public static void invalidateBudget(Twiggy_Account__c owner) {
        if (owner.Cart__c == null) return;
        CartState cart = (CartState)JSON.deserializeStrict(owner.Cart__c,CartState.class);
        cart.approvedHash = null;
        cart.version++;
        owner.Cart__c = JSON.serialize(cart);
    }

    public static Object history(Id accountId) {
        List<Object> orders = new List<Object>();
        for (Twiggy_Order__c row : [SELECT Id, Status__c, Snapshot__c, CreatedDate FROM Twiggy_Order__c
                WHERE Account__c = :accountId WITH USER_MODE ORDER BY CreatedDate DESC, Id DESC LIMIT 10]) {
            Quote q = (Quote)JSON.deserializeStrict(row.Snapshot__c,Quote.class);
            orders.add(new Map<String,Object>{'orderId'=>row.Id,'status'=>simulatedStatus(row,q.etaMinutes,nowUtc()),
                'cart'=>q,'createdAt'=>row.CreatedDate});
        }
        return new Map<String,Object>{'orders'=>orders};
    }

    private static Object existingOrder(Id accountId, String orderId, Boolean cancelRequested) {
        Id key;
        try {
            key = (Id)orderId;
            if (key.getSObjectType() != Twiggy_Order__c.SObjectType) throw new RejectedException('ORDER_UNAVAILABLE');
        } catch (Exception invalidId) {
            throw new RejectedException('ORDER_UNAVAILABLE');
        }
        List<Twiggy_Order__c> rows = [
            SELECT Id, Status__c, Snapshot__c, CreatedDate FROM Twiggy_Order__c
            WHERE Account__c = :accountId AND Id = :key WITH USER_MODE LIMIT 1 FOR UPDATE
        ];
        if (rows.isEmpty()) throw new RejectedException('ORDER_UNAVAILABLE');
        Twiggy_Order__c row = rows[0];
        Quote quote = (Quote)JSON.deserializeStrict(row.Snapshot__c,Quote.class);
        String status = simulatedStatus(row,quote.etaMinutes,nowUtc());
        if (cancelRequested) {
            if (status != 'PLACED') throw new RejectedException('CANNOT_CANCEL');
            status = 'CANCELLED';
            row.Status__c = status;
            update as user row;
        }
        return new Map<String,Object>{'orderId'=>row.Id,'status'=>status,'cart'=>quote,'createdAt'=>row.CreatedDate};
    }
}
