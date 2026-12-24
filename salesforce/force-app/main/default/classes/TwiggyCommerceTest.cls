@IsTest
private class TwiggyCommerceTest {
    @TestSetup static void setupGateway() {
        TwiggyApiTest.createGateway();
    }

    private static Twiggy_Account__c account() {
        Twiggy_Account__c a = new Twiggy_Account__c(
            Profile__c='{"city":"Pune","diet":"veg","allergens":[]}',
            TokenHash__c=EncodingUtil.convertToHex(Crypto.generateAesKey(256)),
            Expires__c=System.now().addHours(1));
        insert a;
        return a;
    }
    private static Map<String,Object> callTool(Twiggy_Account__c a, String action, String body) {
        TwiggyApi.Profile p = (TwiggyApi.Profile)JSON.deserialize(a.Profile__c,TwiggyApi.Profile.class);
        Object value = TwiggyCommerce.run(a,p,action,body);
        return (Map<String,Object>)JSON.deserializeUntyped(JSON.serialize(value));
    }
    private static void denied(Twiggy_Account__c a, String action, String body) {
        try {
            callTool(a, action, body);
            Assert.fail('Expected rejection for ' + action);
        } catch (TwiggyCommerce.RejectedException expected) {}
    }
    private static String addBody(Integer quantity) {
        return '{"restaurantId":"R023","dishId":"D0558","quantity":'+quantity+'}';
    }
    private static String placementBody(Map<String,Object> approval) {
        return JSON.serialize(new Map<String,Object>{'confirmation_id'=>approval.get('confirmation_id')});
    }

    @IsTest static void exactThresholdAndOwnership() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a = account(), b = account();
            Map<String,Object> cart = callTool(a,'add_to_cart',addBody(20));
            Assert.areEqual(2000, cart.get('total'));
            Assert.areEqual(0, callTool(b,'view_cart','{}').get('total'));
            Map<String,Object> preview = callTool(a,'preview_order','{}');
            Assert.areEqual(false,preview.get('requires_high_value_confirmation'));
            denied(a,'place_order','{}');
            String place = placementBody(preview);
            denied(b,'place_order',place);
            Map<String,Object> placed = callTool(a,'place_order',place);
            denied(a,'place_order',place);
            Assert.areEqual(1,[SELECT COUNT() FROM Twiggy_Order__c]);
            Assert.areEqual(0,callTool(a,'view_cart','{}').get('total'));
            String idBody = JSON.serialize(new Map<String,Object>{'orderId'=>placed.get('orderId')});
            denied(b,'track_order',idBody);
            denied(b,'cancel_order',idBody);
            Assert.areEqual('PLACED',callTool(a,'track_order',idBody).get('status'));
            Datetime created = [SELECT CreatedDate FROM Twiggy_Order__c LIMIT 1].CreatedDate;
            TwiggyCommerce.clockOverride = created.addSeconds(119);
            Assert.areEqual('CANCELLED',callTool(a,'cancel_order',idBody).get('status'));
            TwiggyCommerce.clockOverride = created.addHours(1);
            Assert.areEqual('CANCELLED',callTool(a,'track_order',idBody).get('status'));
            denied(a,'cancel_order',idBody);
        }
    }

    @IsTest static void aboveThresholdRequiresExplicitFlag() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a = account();
            callTool(a,'add_to_cart',addBody(21));
            Map<String,Object> preview = callTool(a,'preview_order','{}');
            Assert.areEqual(true,preview.get('requires_high_value_confirmation'));
            Assert.areEqual(true,((Map<String,Object>)preview.get('safety')).get('high_value_confirmation_required'));
            String body = placementBody(preview);
            denied(a,'place_order',body);
            denied(a,'place_order',body.replace('}',',"confirm_high_value":false}'));
            denied(a,'place_order',body.replace('}',',"confirm_high_value":"true"}'));
            String place = body.replace('}',',"confirm_high_value":true}');
            Assert.areEqual('PLACED',callTool(a,'place_order',place).get('status'));
        }
    }

    @IsTest static void invalidationAndExpiry() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a = account();
            denied(a,'preview_order','{}');
            callTool(a,'add_to_cart',addBody(1));
            Map<String,Object> preview = callTool(a,'preview_order','{}');
            String place = placementBody(preview);
            callTool(a,'add_to_cart',addBody(1));
            denied(a,'place_order',place);
            preview = callTool(a,'preview_order','{}');
            place = placementBody(preview);
            TwiggyCommerce.clockOverride = System.now().addMinutes(5);
            denied(a,'place_order',place);
            Assert.areEqual(0,[SELECT COUNT() FROM Twiggy_Order__c]);
        }
    }

    @IsTest static void untrustedInputsAndDiet() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a = account();
            denied(a,'add_to_cart',addBody(0));
            denied(a,'add_to_cart',addBody(100));
            denied(a,'add_to_cart',addBody(1).replace('}',',"price":1}'));
            denied(a,'add_to_cart',addBody(1).replace('R023','R047'));
            denied(a,'view_cart','{"userId":"other"}');
            a.Profile__c='{"city":"Pune","diet":"veg","allergens":["peanut"]}';
            denied(a,'add_to_cart',addBody(1));
            a.Profile__c='{"city":"Bengaluru","diet":"veg","allergens":[]}';
            denied(a,'add_to_cart','{"restaurantId":"R001","dishId":"D0002","quantity":1}');
            denied(a,'add_to_cart','{"restaurantId":"R013","dishId":"D0301","quantity":1}');
        }
    }

    @IsTest static void proofBoundToAccountCartAndLatestPreview() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a = account(), b = account();
            callTool(a,'add_to_cart',addBody(1));
            callTool(b,'add_to_cart',addBody(1));
            Map<String,Object> stale = callTool(a,'preview_order','{}');
            Map<String,Object> current = callTool(a,'preview_order','{}');
            denied(a,'place_order',placementBody(stale));
            String proof = placementBody(current);
            // Even copying the entire approval to an identical cart cannot transfer ownership.
            b.Approval__c = a.Approval__c;
            denied(b,'place_order',proof);
            String previous = a.Approval__c;
            callTool(a,'add_to_cart',addBody(1));
            a.Approval__c = previous;
            denied(a,'place_order',proof);
            Assert.areEqual(0,[SELECT COUNT() FROM Twiggy_Order__c]);
        }
    }

    @IsTest static void recheckSafetyAtCheckout() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a = account();
            callTool(a,'add_to_cart',addBody(1));
            Map<String,Object> preview = callTool(a,'preview_order','{}');
            String proof = placementBody(preview);
            a.Profile__c='{"city":"Pune","diet":"veg","allergens":["peanut"]}';
            denied(a,'place_order',proof);
            Assert.areEqual(0,[SELECT COUNT() FROM Twiggy_Order__c]);
        }
    }

    @IsTest static void trackingWithoutAddressUsesSimulationOnly() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a = account();
            callTool(a,'add_to_cart',addBody(1));
            Map<String,Object> preview = callTool(a,'preview_order','{}');
            String proof = placementBody(preview);
            Map<String,Object> placed = callTool(a,'place_order',proof);
            String body = JSON.serialize(new Map<String,Object>{'orderId'=>placed.get('orderId')});
            Datetime created = [SELECT CreatedDate FROM Twiggy_Order__c LIMIT 1].CreatedDate;
            TwiggyCommerce.clockOverride = created.addMinutes(25);
            Assert.areEqual('OUT_FOR_DELIVERY',callTool(a,'track_order',body).get('status'));
            TwiggyCommerce.clockOverride = created.addMinutes(30);
            Map<String,Object> result = callTool(a,'track_order',body);
            Assert.areEqual('DELIVERED',result.get('status'));
            Assert.isNull(((Map<String,Object>)result.get('cart')).get('etaMinutes'));
        }
    }

    @IsTest static void cancellationCutoffAndDelivery() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a = account();
            a.Profile__c='{"city":"Pune","diet":"veg","allergens":[],"lat":18.52841,"lng":73.93006}';
            callTool(a,'add_to_cart',addBody(1));
            Map<String,Object> preview = callTool(a,'preview_order','{}');
            String place = placementBody(preview);
            Map<String,Object> placed = callTool(a,'place_order',place);
            String body = JSON.serialize(new Map<String,Object>{'orderId'=>placed.get('orderId')});
            Datetime created = [SELECT CreatedDate FROM Twiggy_Order__c LIMIT 1].CreatedDate;
            Map<Integer,String> checkpoints = new Map<Integer,String>{
                0=>'PLACED',119=>'PLACED',120=>'ACCEPTED',239=>'ACCEPTED',
                240=>'PREPARING',779=>'PREPARING',780=>'OUT_FOR_DELIVERY',
                1079=>'OUT_FOR_DELIVERY',1080=>'DELIVERED',3600=>'DELIVERED'
            };
            for (Integer seconds : checkpoints.keySet()) {
                TwiggyCommerce.clockOverride = created.addSeconds(seconds);
                Assert.areEqual(checkpoints.get(seconds),callTool(a,'track_order',body).get('status'),
                    'Elapsed seconds ' + seconds);
                if (seconds >= 120) denied(a,'cancel_order',body);
            }
            Assert.areEqual('PLACED',[SELECT Status__c FROM Twiggy_Order__c LIMIT 1].Status__c);
        }
    }

    @IsTest static void editRemoveSwap() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a = account();
            Map<String,Object> cart = callTool(a,'add_to_cart',addBody(3));
            Assert.areEqual(new Map<String,Object>{'diet_ok'=>true,'allergens_ok'=>true,
                'restaurant_open'=>true,'high_value_confirmation_required'=>false},cart.get('safety'));
            Assert.areEqual(200,callTool(a,'add_to_cart',addBody(2).replace('}',',"mode":"set"}')).get('total'));
            String proof = placementBody(callTool(a,'preview_order','{}'));
            Assert.isNull(callTool(a,'add_to_cart',addBody(0)).get('restaurantId'));
            Assert.areEqual(151,callTool(a,'add_to_cart',addBody(1).replace('D0558','D0551')).get('total'));
            denied(a,'place_order',proof);
            Assert.areEqual(0,callTool(a,'add_to_cart','{"restaurantId":"R023","dishId":"D0551","mode":"remove"}').get('total'));
        }
    }

    private static Twiggy_Account__c budgetUser() {
        Twiggy_Account__c a=account();
        a.Profile__c='{"city":"Pune","diet":"veg","allergens":[],"budget":150}';
        update a;
        return a;
    }
    @IsTest static void budgetBoundaries() {
        Assert.areEqual(0,TwiggyCommerce.excess(150,150,false));
        Assert.areEqual(1,TwiggyCommerce.excess(150,150,true));
        Assert.areEqual(1,TwiggyCommerce.excess(151,150,false));
        Assert.isFalse(TwiggyCommerce.highValue(2000));
        Assert.isTrue(TwiggyCommerce.highValue(2001));
    }
    @IsTest static void budgetRegression() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a=budgetUser(), b=budgetUser();
            Assert.areEqual(100,callTool(a,'add_to_cart',addBody(1)).get('total'));
            callTool(b,'add_to_cart',addBody(1));
            String change=addBody(21).replace('}',',"mode":"set"}');
            Map<String,Object> warning=callTool(a,'add_to_cart',change);
            Assert.areEqual('BUDGET_APPROVAL_REQUIRED',warning.get('code'));
            Assert.areEqual(2100,warning.get('proposed_total'));
            Assert.areEqual(1950,warning.get('amount_exceeded'));
            Assert.areEqual(100,callTool(a,'view_cart','{}').get('total'));
            String retry=change.replace('}',',"budget_approval_id":"'+warning.get('budget_approval_id')+'"}');
            denied(b,'add_to_cart',retry);
            Assert.areEqual(2100,callTool(a,'add_to_cart',retry).get('total'));
            denied(a,'add_to_cart',retry);
            String proof=placementBody(callTool(a,'preview_order','{}'));
            denied(a,'place_order',proof);
            Assert.areEqual('PLACED',callTool(a,'place_order',proof.replace('}',',"confirm_high_value":true}')).get('status'));
        }
    }
    @IsTest static void replacementAndHardLimit() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a=budgetUser();
            callTool(a,'add_to_cart',addBody(1));
            String swap='{"restaurantId":"R023","dishId":"D0551","replaceDishId":"D0558","quantity":1}';
            Map<String,Object> w=callTool(a,'add_to_cart',swap);
            Assert.areEqual(151,w.get('proposed_total'));
            String retry=swap.replace('}',',"budget_approval_id":"'+w.get('budget_approval_id')+'"}');
            callTool(a,'add_to_cart',addBody(1).replace('}',',"mode":"set"}'));
            denied(a,'add_to_cart',retry);
            callTool(a,'add_to_cart','{"mode":"limit","amount":100,"exclusive":true}');
            Assert.areEqual('BUDGET_LIMIT_EXCEEDED',callTool(a,'preview_order','{}').get('code'));
            Assert.areEqual('BUDGET_LIMIT_EXCEEDED',callTool(a,'add_to_cart',swap).get('code'));
            denied(a,'add_to_cart',addBody(1).replace('}',',"budget":5000}'));
            callTool(a,'add_to_cart','{"mode":"limit","amount":100,"exclusive":false}');
            String proof=placementBody(callTool(a,'preview_order','{}'));
            callTool(a,'add_to_cart','{"mode":"limit","amount":100,"exclusive":true}');
            Assert.areEqual('BUDGET_LIMIT_EXCEEDED',callTool(a,'place_order',proof).get('code'));
            Assert.areEqual(0,[SELECT COUNT() FROM Twiggy_Order__c]);
        }
    }

    @IsTest static void staleBudgetAndSafety() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a=budgetUser();
            String change=addBody(2);
            Map<String,Object> w=callTool(a,'add_to_cart',change);
            String retry=change.replace('}',',"budget_approval_id":"'+w.get('budget_approval_id')+'"}');
            String original=a.Profile__c;
            a.Profile__c=original.replace('[]','["peanut"]');
            denied(a,'add_to_cart',retry);
            a.Profile__c=original;
            callTool(a,'add_to_cart',retry);
            String checkout=placementBody(callTool(a,'preview_order','{}'));
            callTool(a,'add_to_cart',addBody(1).replace('}',',"mode":"set"}'));
            denied(a,'place_order',checkout);
            Assert.areEqual('BUDGET_APPROVAL_REQUIRED',callTool(a,'add_to_cart',addBody(1)).get('code'));
            denied(a,'add_to_cart',retry);
            Assert.areEqual(original,[SELECT Profile__c FROM Twiggy_Account__c WHERE Id=:a.Id].Profile__c);
        }
    }
    @IsTest static void lowerLimitAndReduce() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a=account();
            callTool(a,'add_to_cart',addBody(2));
            callTool(a,'add_to_cart',addBody(1).replace('D0558','D0551'));
            callTool(a,'add_to_cart','{"mode":"limit","amount":100,"exclusive":false}');
            Assert.areEqual(200,callTool(a,'add_to_cart',addBody(0).replace('D0558','D0551')).get('total'));
            Assert.areEqual('BUDGET_LIMIT_EXCEEDED',callTool(a,'preview_order','{}').get('code'));
            Assert.areEqual(100,callTool(a,'add_to_cart',addBody(1).replace('}',',"mode":"set"}')).get('total'));
            Assert.isNotNull(callTool(a,'preview_order','{}').get('confirmation_id'));
        }
    }

    @IsTest static void previewBudgetChallengeCannotPlace() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a=account();
            callTool(a,'add_to_cart',addBody(2));
            a.Profile__c=a.Profile__c.replace('}',',"budget":150}');
            Map<String,Object> w=callTool(a,'preview_order','{}');
            String idValue=(String)w.get('budget_approval_id');
            Assert.isNotNull(idValue);
            Assert.isFalse(w.containsKey('confirmation_id'));
            String wrong='{"confirmation_id":"'+idValue+'"}';
            Assert.areEqual('BUDGET_APPROVAL_REQUIRED',callTool(a,'place_order',wrong).get('code'));
            String retry='{"budget_approval_id":"'+idValue+'"}';
            Map<String,Object> preview=callTool(a,'preview_order',retry);
            denied(a,'place_order',wrong);
            Assert.areEqual('PLACED',callTool(a,'place_order',placementBody(preview)).get('status'));
        }
    }
    @IsTest static void bengaluruBoundariesAndAddress() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            for (Integer n : new List<Integer>{2000,2001}) {
                Twiggy_Account__c a = account();
                a.Profile__c='{"city":"Bengaluru","diet":"veg","allergens":[]}';
                a.Address__c='Synthetic address';
                List<Integer> quantities=n==2000?new List<Integer>{2,3,2}:new List<Integer>{5,1};
                List<String> dishes=new List<String>{'D0001','D0004','D0009'};
                Map<String,Object> cart;
                for (Integer i=0;i<quantities.size();i++) {
                    cart=callTool(a,'add_to_cart',JSON.serialize(new Map<String,Object>{
                        'restaurantId'=>'R001','dishId'=>dishes[i],'quantity'=>quantities[i]}));
                }
                Assert.areEqual(n,cart.get('total'));
                Map<String,Object> preview=callTool(a,'preview_order','{}');
                Assert.areEqual(n>2000,preview.get('requires_high_value_confirmation'));
                if(n>2000) denied(a,'place_order',placementBody(preview));
                a.Address__c='Changed address';
                denied(a,'place_order',placementBody(preview));
            }
        }
    }
    @IsTest static void isolatedHistoryClearAndReorder() {
        System.runAs(TwiggyApiTest.gatewayUser()) {
            Twiggy_Account__c a=account(), b=account();
            Map<String,Object> cart=callTool(a,'add_to_cart',addBody(1));
            denied(a,'add_to_cart','{"mode":"clear","version":0}');
            Map<String,Object> preview=callTool(a,'preview_order','{}');
            Map<String,Object> placed=callTool(a,'place_order',placementBody(preview));
            String args=JSON.serialize(new Map<String,Object>{'mode'=>'reorder','orderId'=>placed.get('orderId')});
            denied(a,'add_to_cart',args);
            TwiggyCommerce.clockOverride=System.now().addHours(1);
            denied(b,'add_to_cart',args);
            Assert.isFalse(JSON.serialize(TwiggyCommerce.history(b.Id)).contains((String)placed.get('orderId')));
            Assert.isTrue(JSON.serialize(TwiggyCommerce.history(a.Id)).contains('DELIVERED'));
            cart=callTool(a,'add_to_cart',args);
            Assert.areEqual(100,cart.get('total'));
            denied(a,'add_to_cart',args);
            String clear=JSON.serialize(new Map<String,Object>{'mode'=>'clear','version'=>cart.get('version')});
            Assert.areEqual(0,callTool(a,'add_to_cart',clear).get('total'));
            denied(a,'add_to_cart',clear);
            Assert.areEqual(1,[SELECT COUNT() FROM Twiggy_Order__c]);
        }
    }
}
