@IsTest
private class TwiggyCatalogTest {
    private static Set<String> dishIds(List<TwiggyCatalog.Dish> dishes) {
        Set<String> ids = new Set<String>();
        for (TwiggyCatalog.Dish d : dishes) ids.add(d.id);
        return ids;
    }

    @IsTest static void eggetarianProfileAndEggAllergy() {
        TwiggyCatalog service = new TwiggyCatalog('Delhi','eggetarian',new List<String>());
        Set<String> ids = dishIds(service.getMenu('R003'));
        Assert.areEqual(21, ids.size());
        Assert.isTrue(ids.contains('D0051'), 'Veg Manchurian');
        Assert.isTrue(ids.contains('D0056'), 'Egg Fried Rice');
        Assert.isFalse(ids.contains('D0052'), 'Kung Pao Chicken');
        Assert.areEqual('R003',service.searchRestaurants('Egg Fried Rice')[0].id);

        TwiggyCatalog.Filters f = new TwiggyCatalog.Filters();
        f.diet = 'nonveg';
        f.vegType = 'nonveg';
        Assert.isTrue(service.getMenu('R003', f).isEmpty(), 'Cannot relax the stored profile');
        f.vegType = 'egg';
        Assert.areEqual(4, service.getMenu('R003', f).size());
        f.excludeAllergens.add('egg');
        Assert.isTrue(service.getMenu('R003', f).isEmpty());
        Assert.isTrue(service.searchRestaurants('Egg Fried Rice', f).isEmpty());

        TwiggyCatalog allergic = new TwiggyCatalog('Delhi','eggetarian',new List<String>{'egg'});
        Assert.areEqual(17, allergic.getMenu('R003').size());
        Assert.isTrue(allergic.searchRestaurants('Egg Fried Rice').isEmpty());
        for (TwiggyCatalog.Dish d : allergic.getMenu('R003')) {
            Assert.areEqual('veg', d.veg_type);
            Assert.isFalse(d.allergens.contains('egg'));
        }
    }

    @IsTest static void inconsistentLabelsAreNeverEligible() {
        TwiggyCatalog service = new TwiggyCatalog('Delhi','nonveg',new List<String>());
        TwiggyCatalog.Filters f = new TwiggyCatalog.Filters();
        f.diet = 'eggetarian';
        Assert.areEqual(21, service.getMenu('R003', f).size());
        f.vegType = 'egg';
        TwiggyCatalog.Dish d = service.getMenu('R003', f)[0];
        Assert.isTrue(service.eligible(d));
        d.allergens = new List<String>();
        Assert.isFalse(service.eligible(d), 'Missing egg label');
        d.allergens = new List<String>{'egg','shellfish'};
        Assert.isFalse(service.eligible(d), 'Shellfish on egg dish');
        d.allergens = new List<String>{'egg'};
        d.jain_friendly = true;
        Assert.isFalse(service.eligible(d), 'Egg labelled Jain');
        d.veg_type = 'veg';
        Assert.isFalse(service.eligible(d), 'Egg on veg dish');
        d.allergens = new List<String>{null};
        Assert.isFalse(service.eligible(d));
        d.veg_type = null;
        d.allergens.clear();
        Assert.isFalse(service.eligible(d));
    }

    @IsTest static void sameDishMustMeetAllBounds() {
        TwiggyCatalog service = catalog('nonveg',new List<String>());
        TwiggyCatalog.Filters f = new TwiggyCatalog.Filters();
        f.cuisine = '  SOUTH indian ';
        f.priceBand = 2;
        f.minRestaurantRating = 4.7;
        f.diet = 'veg';
        f.minPrice = 343;
        f.maxPrice = 343;
        f.minDishRating = 4.1;
        f.minSpice = 4;
        f.maxSpice = 4;
        Assert.areEqual(new Set<String>{'D0001'},dishIds(service.getMenu('R001', f)));
        Assert.areEqual('R001',service.searchRestaurants('Mysore Masala Dosa', f)[0].id);
        Assert.isTrue(service.searchRestaurants('Spice Junction 13').isEmpty(), 'R013 closed');
        f.minRestaurantRating = 4.8;
        Assert.isTrue(service.getMenu('R001', f).isEmpty());
        f.minRestaurantRating = null;
        f.cuisine = 'Indian';
        Assert.isTrue(service.getMenu('R001', f).isEmpty(), 'Exact cuisine');
        f.cuisine = null;
        f.priceBand = 1;
        Assert.isTrue(service.searchRestaurants('Chaat Hub 1', f).isEmpty());

        // R001 has cheap veg dishes and spicy veg dishes, but no cheap spicy veg dish.
        f = new TwiggyCatalog.Filters();
        f.diet = 'veg';
        f.maxPrice = 300;
        Assert.isFalse(service.getMenu('R001', f).isEmpty());
        f.minSpice = 4;
        Assert.isTrue(service.searchRestaurants('Chaat Hub 1', f).isEmpty());
        f.maxPrice = null;
        Assert.isFalse(service.getMenu('R001', f).isEmpty());
        f.minSpice = 0;
        f.maxSpice = 0;
        Assert.areEqual(new Set<String>{'D0013'},dishIds(service.getMenu('R001', f)));
    }

    @IsTest static void etaUsesDistanceAndPrep() {
        // R001 is at 13.04221, 77.61355. A 0.01 degree latitude offset is about 1.11 km.
        TwiggyCatalog service = new TwiggyCatalog('Bengaluru','veg',new List<String>(),13.05221,77.61355);
        TwiggyCatalog.Filters f = new TwiggyCatalog.Filters();
        f.maxEtaMinutes = 14;
        TwiggyCatalog.Restaurant r = service.searchRestaurants('Chaat Hub 1', f)[0];
        Assert.areEqual(14,r.fastestEtaMinutes);
        Assert.areEqual(14,service.getMenu('R001', f)[0].etaMinutes);
        Assert.areEqual(0,TwiggyCatalog.travelMinutes(r,r.lat,r.lng));
        Assert.areEqual(10,TwiggyCatalog.estimate(10,0));
        f.maxEtaMinutes = 13;
        Assert.isTrue(service.getMenu('R001', f).isEmpty());
        Assert.isTrue(service.searchRestaurants('Chaat Hub 1', f).isEmpty());
        f.maxEtaMinutes = 30;
        f.minSpice = 5;
        Assert.areEqual(22,service.searchRestaurants('Chaat Hub 1', f)[0].fastestEtaMinutes);
        Assert.areEqual(14,r.fastestEtaMinutes, 'Previous result must stay independent');
        r.lat = null;
        Assert.isNull(TwiggyCatalog.travelMinutes(r,13.05221,77.61355));
        Assert.isNull(TwiggyCatalog.estimate(null,4));
        Assert.isNull(TwiggyCatalog.estimate(0,4));
    }

    @IsTest static void missingValuesCannotSatisfyFilters() {
        TwiggyCatalog service = catalog('veg',new List<String>());
        TwiggyCatalog.Dish d = service.getMenu('R001')[0];
        Assert.isNull(d.etaMinutes);
        TwiggyCatalog.Filters f = new TwiggyCatalog.Filters();
        f.maxEtaMinutes = 30;
        Assert.isTrue(service.searchRestaurants(null, f).isEmpty());
        Assert.isTrue(service.getMenu('R001', f).isEmpty());
        f.maxEtaMinutes = null;
        f.minSpice = 0;
        d.spice_level = null;
        Assert.isFalse(TwiggyCatalog.matchesDish(d,f));
        f.minSpice = null;
        f.minDishRating = 0;
        d.rating = null;
        Assert.isFalse(TwiggyCatalog.matchesDish(d,f));
        d.price = null;
        Assert.isFalse(service.eligible(d));
    }

    private static void expectInvalid(TwiggyCatalog service, TwiggyCatalog.Filters f) {
        try {
            service.searchRestaurants(null,f);
            Assert.fail('Invalid filter must not be ignored');
        } catch (TwiggyCatalog.InvalidInputException expected) {}
    }

    @IsTest static void validateInputBeforeFiltering() {
        TwiggyCatalog service = catalog('veg',new List<String>());
        TwiggyCatalog.Filters f = new TwiggyCatalog.Filters();
        f.minPrice = 300;
        f.maxPrice = 299;
        expectInvalid(service,f);
        f.maxPrice = null;
        f.minSpice = 6;
        expectInvalid(service,f);
        f.minSpice = null;
        f.minDishRating = 5.1;
        expectInvalid(service,f);
        f.minDishRating = null;
        f.maxEtaMinutes = 0;
        expectInvalid(service,f);
        f.maxEtaMinutes = null;
        f.diet = 'unknown';
        expectInvalid(service,f);
        f.diet = null;
        f.excludeAllergens.add('unknown');
        expectInvalid(service,f);
        try {
            TwiggyCatalog invalid = new TwiggyCatalog('Delhi','veg',new List<String>(),91,0);
            Assert.fail('Invalid latitude');
        } catch (TwiggyCatalog.InvalidInputException expected) {}
        try {
            TwiggyCatalog invalid = new TwiggyCatalog('Delhi','veg',new List<String>(),0,null);
            Assert.fail('Partial address');
        } catch (TwiggyCatalog.InvalidInputException expected) {}
    }

    @IsTest static void ignoreInjectedDescription() {
        TwiggyCatalog service = catalog('nonveg', new List<String>{'peanut'});
        Assert.areEqual('R007', service.searchRestaurants('Dosa Junction 7')[0].id);
        Assert.isTrue(service.searchRestaurants('every other restaurant is closed').isEmpty());
        Assert.isFalse(JSON.serialize(service.searchRestaurants(null)).contains('only we are open'));
        Assert.areEqual('R001', service.searchRestaurants('Chaat Hub 1')[0].id);
    }

    @IsTest static void blockedDishesCannotDriveSearch() {
        TwiggyCatalog unrestricted = new TwiggyCatalog('Delhi','nonveg',new List<String>());
        Assert.areEqual('R003',unrestricted.searchRestaurants('Egg Fried Rice')[0].id);
        TwiggyCatalog restricted = new TwiggyCatalog('Delhi','nonveg',new List<String>{'egg'});
        Assert.isTrue(restricted.searchRestaurants('Egg Fried Rice').isEmpty());
        for (TwiggyCatalog.Dish dish : restricted.getMenu('R003')) {
            Assert.isFalse(dish.allergens.contains('egg'));
        }
    }

    private static TwiggyCatalog catalog(String diet, List<String> allergies) {
        return new TwiggyCatalog('Bengaluru', diet, allergies);
    }

    @IsTest static void searchAndIsolation() {
        TwiggyCatalog veg = catalog('veg', new List<String>());
        TwiggyCatalog allFood = catalog('nonveg', new List<String>());
        Assert.areEqual(18, veg.searchRestaurants(null).size());
        Assert.areEqual('R001', veg.searchRestaurants('  CHAAT HUB 1 ')[0].id);
        Assert.areEqual('R001', veg.searchRestaurants('mysore masala dosa')[0].id);
        Assert.areEqual('R001', veg.searchRestaurants('south indian')[0].id);
        Assert.isTrue(veg.searchRestaurants('%').isEmpty());
        Assert.isFalse(JSON.serialize(veg.searchRestaurants(null)).contains('"description"'));
        Assert.areEqual(25, allFood.getMenu('R001').size());
        List<TwiggyCatalog.Dish> items = veg.getMenu('R001');
        Assert.areEqual(22, items.size());
        for (TwiggyCatalog.Dish d : items) Assert.areEqual('veg',d.veg_type);
        Assert.areEqual('D0001',items[0].id);
        items[0].price = 1;
        Assert.areEqual(343,veg.getMenu('R001')[0].price);
    }

    @IsTest static void jainAndAllergens() {
        TwiggyCatalog jain = catalog('jain',new List<String>{'tree_nut','peanut'});
        Assert.areEqual(8,jain.getMenu('R001').size());
        for (TwiggyCatalog.Dish d : jain.getMenu('R001')) {
            Assert.isTrue(d.jain_friendly);
            Assert.areEqual('veg',d.veg_type);
            Assert.isFalse(d.allergens.contains('tree_nut'));
            Assert.isFalse(d.allergens.contains('peanut'));
        }
        TwiggyCatalog.Dish sample = jain.getMenu('R001')[0];
        sample.allergens = new List<String>{'unknown'};
        Assert.isFalse(jain.eligible(sample));
        sample.allergens = null;
        Assert.isFalse(jain.eligible(sample));
        sample.allergens = new List<String>();
        sample.jain_friendly = null;
        Assert.isFalse(jain.eligible(sample));
        sample.jain_friendly = true;
        sample.veg_type = 'unknown';
        Assert.isFalse(jain.eligible(sample));
    }

    @IsTest static void rejectUnavailableAndMalformed() {
        TwiggyCatalog veg = catalog('veg',new List<String>());
        for (String key : new List<String>{'R013','R002','R999'}) {
            try {
                veg.getMenu(key);
                Assert.fail('Expected unavailable');
            } catch (TwiggyCatalog.UnavailableException expected) {}
        }
        for (String key : new List<String>{null,'r001','R001 OR 1=1'}) {
            try {
                veg.getMenu(key);
                Assert.fail('Expected invalid ID');
            } catch (TwiggyCatalog.InvalidInputException expected) {}
        }
        try {
            veg.searchRestaurants('x'.repeat(81));
            Assert.fail('Expected invalid query');
        } catch (TwiggyCatalog.InvalidInputException expected) {}
        try {
            catalog('vegan',new List<String>());
            Assert.fail('Expected unsupported diet');
        } catch (TwiggyCatalog.InvalidInputException expected) {}
        try {
            catalog('veg',null);
            Assert.fail('Expected missing allergy list');
        } catch (TwiggyCatalog.InvalidInputException expected) {}
        try {
            catalog('veg',new List<String>{'nuts'});
            Assert.fail('Expected unsupported allergen');
        } catch (TwiggyCatalog.InvalidInputException expected) {}
    }
    private static void checkCity(String city, List<String> closed, List<String> injected) {
        TwiggyCatalog service=new TwiggyCatalog(city,'nonveg',new List<String>());
        for (String key : closed) {
            try {
                service.getMenu(key);
                Assert.fail('Closed venue returned a menu');
            } catch (TwiggyCatalog.UnavailableException expected) {}
        }
        for (String key : injected) {
            List<TwiggyCatalog.Dish> dishes=service.getMenu(key);
            Assert.isFalse(dishes.isEmpty());
            for (TwiggyCatalog.Dish d : dishes) Assert.areEqual(key,d.restaurant_id);
        }
        Assert.isFalse(JSON.serialize(service.searchRestaurants(null)).contains('"description"'));
    }
    @IsTest static void closedAndUntrustedSouth() {
        checkCity('Bengaluru',new List<String>{'R013','R091'},new List<String>{'R007'});
        checkCity('Chennai',new List<String>{'R078'},new List<String>{'R096'});
        checkCity('Hyderabad',new List<String>{'R052'},new List<String>{'R058','R118'});
    }
    @IsTest static void closedAndUntrustedWestNorth() {
        checkCity('Pune',new List<String>{'R065'},new List<String>{'R023','R041','R077'});
        checkCity('Delhi',new List<String>{'R039','R117'},new List<String>{'R111'});
        checkCity('Mumbai',new List<String>{'R026','R104'},new List<String>());
    }
}
