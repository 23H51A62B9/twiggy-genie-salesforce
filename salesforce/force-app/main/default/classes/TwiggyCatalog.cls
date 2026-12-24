public with sharing class TwiggyCatalog {
    public class InvalidInputException extends Exception {}
    public class UnavailableException extends Exception {}

    private static final Set<String> CITIES = new Set<String>{
        'Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'
    };
    private static final Set<String> KNOWN = new Set<String>{
        'peanut','tree_nut','dairy','egg','soy','gluten','shellfish'
    };
    public class Restaurant {
        public String id, name, city, cuisine, open_hours;
        public Boolean is_open;
        public Decimal rating, lat, lng;
        public Integer price_band;
        // Derived only from dishes that survived this search.
        public Integer fastestEtaMinutes;
        public List<Dish> matchingDishes;
    }
    public class Dish {
        public String id, restaurant_id, name, veg_type;
        public Boolean jain_friendly;
        public List<String> allergens;
        public Integer price, prep_minutes, spice_level;
        public Decimal rating;
        public Integer etaMinutes;
    }
    public class Filters {
        public String cuisine, diet, vegType;
        public List<String> excludeAllergens = new List<String>();
        public Integer priceBand, minPrice, maxPrice, minSpice, maxSpice, maxEtaMinutes;
        public Decimal minRestaurantRating, minDishRating;
    }
    private class CatalogData {
        public List<Restaurant> restaurants;
        public List<Dish> dishes;
    }

    private static final Set<String> DIETS = new Set<String>{'veg','eggetarian','nonveg','jain'};
    private static final Set<String> TYPES = new Set<String>{'veg','egg','nonveg'};
    private static final Pattern DISH_ID = Pattern.compile('D[0-9]{4}');
    private String diet;
    private Set<String> excluded;
    private Map<String,Restaurant> openRestaurants = new Map<String,Restaurant>();
    private Map<String,List<Dish>> menus = new Map<String,List<Dish>>();

    // Construct once per request from the authenticated user's stored profile.
    public TwiggyCatalog(String city, String diet, List<String> allergies) {
        this(city, diet, allergies, null, null);
    }

    // Coordinates come from the verified delivery address, never an ETA supplied by a client.
    public TwiggyCatalog(String city, String diet, List<String> allergies, Decimal lat, Decimal lng) {
        if (!CITIES.contains(city) || !DIETS.contains(diet)) {
            throw new InvalidInputException('Invalid profile');
        }
        if ((lat != null || lng != null) && !validPoint(lat, lng)) {
            throw new InvalidInputException('Invalid delivery coordinates');
        }
        this.diet = diet;
        checkAllergens(allergies);
        excluded = new Set<String>(allergies);
        String resourceName = 'Twiggy_' + city;
        List<StaticResource> resources = [
            SELECT Body FROM StaticResource WHERE Name = :resourceName AND NamespacePrefix = null LIMIT 1
        ];
        if (resources.isEmpty()) throw new UnavailableException('Missing catalogue');
        CatalogData data = (CatalogData)JSON.deserializeStrict(resources[0].Body.toString(), CatalogData.class);
        Map<String,Integer> travel = new Map<String,Integer>();
        for (Restaurant r : data.restaurants) {
            if (r != null && r.is_open == true && city.equals(r.city) && validRestaurantId(r.id)
                && String.isNotBlank(r.name) && String.isNotBlank(r.cuisine)) {
                openRestaurants.put(r.id, r);
                travel.put(r.id, travelMinutes(r, lat, lng));
                menus.put(r.id, new List<Dish>());
            }
        }
        for (Dish d : data.dishes) {
            if (d != null && menus.containsKey(d.restaurant_id) && eligible(d)) {
                d.etaMinutes = estimate(d.prep_minutes, travel.get(d.restaurant_id));
                menus.get(d.restaurant_id).add(d);
            }
        }
    }

    private static void checkAllergens(List<String> labels) {
        if (labels == null || labels.size() > KNOWN.size()) {
            throw new InvalidInputException('Invalid allergen list');
        }
        for (String label : labels) {
            if (!KNOWN.contains(label)) throw new InvalidInputException('Unsupported allergen');
        }
    }

    private static Boolean validPoint(Decimal lat, Decimal lng) {
        return lat != null && lng != null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
    }

    // Straight-line distance at an assumed 20 km/h, rounded up to whole minutes.
    private static final Decimal SPEED_KMH = 20;
    @TestVisible
    private static Integer travelMinutes(Restaurant r, Decimal lat, Decimal lng) {
        if (!validPoint(lat, lng) || !validPoint(r.lat, r.lng)) return null;
        if (r.lat == lat && r.lng == lng) return 0;
        Double km = System.Location.getDistance(System.Location.newInstance(r.lat, r.lng),
            System.Location.newInstance(lat, lng), 'km');
        return (Decimal.valueOf(km) * 60 / SPEED_KMH).setScale(0, RoundingMode.CEILING).intValue();
    }

    @TestVisible
    private static Integer estimate(Integer prep, Integer travel) {
        if (prep == null || prep <= 0 || travel == null || travel < 0 || prep > 2147483647 - travel) {
            return null;
        }
        return prep + travel;
    }

    private static Boolean validRestaurantId(String key) {
        return key != null && Pattern.matches('R[0-9]{3}', key);
    }

    @TestVisible
    private Boolean eligible(Dish d) {
        if (d == null || d.id == null || !DISH_ID.matcher(d.id).matches()
            || String.isBlank(d.name) || d.price == null || d.price <= 0
            || d.allergens == null || d.jain_friendly == null
            || !TYPES.contains(d.veg_type)) return false;
        if (d.jain_friendly && d.veg_type != 'veg') return false;
        if (d.veg_type == 'egg' && !d.allergens.contains('egg')) return false;
        for (String item : d.allergens) {
            if (!KNOWN.contains(item) || excluded.contains(item)
                || (d.veg_type == 'veg' && item == 'egg')
                || (d.veg_type != 'nonveg' && item == 'shellfish')) return false;
        }
        return allowsDiet(d, diet);
    }

    private static Boolean allowsDiet(Dish d, String requested) {
        if (requested == 'nonveg') return true;
        if (requested == 'eggetarian') return d.veg_type == 'veg' || d.veg_type == 'egg';
        if (requested == 'veg') return d.veg_type == 'veg';
        return requested == 'jain' && d.veg_type == 'veg' && d.jain_friendly;
    }

    private static Boolean invalidRating(Decimal rating) {
        return rating != null && (rating < 0 || rating > 5);
    }

    private static void validateFilters(Filters f) {
        if (f == null) throw new InvalidInputException('Missing filters');
        checkAllergens(f.excludeAllergens);
        if ((f.cuisine != null && (String.isBlank(f.cuisine) || f.cuisine.length() > 80))
            || (f.diet != null && !DIETS.contains(f.diet))
            || (f.vegType != null && !TYPES.contains(f.vegType))) {
            throw new InvalidInputException('Invalid cuisine, diet or dish type');
        }
        if ((f.priceBand != null && (f.priceBand < 1 || f.priceBand > 4))
            || !validRange(f.minPrice, f.maxPrice, 2147483647)
            || invalidRating(f.minRestaurantRating) || invalidRating(f.minDishRating)
            || !validRange(f.minSpice, f.maxSpice, 5)
            || (f.maxEtaMinutes != null && f.maxEtaMinutes <= 0)) {
            throw new InvalidInputException('Invalid filter range');
        }
    }

    private static Boolean validRange(Integer low, Integer high, Integer upperBound) {
        return (low == null || (low >= 0 && low <= upperBound))
            && (high == null || (high >= 0 && high <= upperBound))
            && (low == null || high == null || low <= high);
    }

    private static Boolean inRange(Integer value, Integer low, Integer high) {
        return value != null && (low == null || value >= low) && (high == null || value <= high);
    }

    private static Boolean meetsRating(Decimal rating, Decimal minimum) {
        return minimum == null || (rating != null && !invalidRating(rating) && rating >= minimum);
    }

    private static Boolean matchesRestaurant(Restaurant r, Filters f) {
        return (f.cuisine == null || r.cuisine.equalsIgnoreCase(f.cuisine.trim()))
            && (f.priceBand == null || r.price_band == f.priceBand)
            && meetsRating(r.rating, f.minRestaurantRating);
    }

    // Only called on the profile-safe menu. Request constraints can only narrow it.
    @TestVisible
    private static Boolean matchesDish(Dish d, Filters f) {
        if (f.diet != null && !allowsDiet(d, f.diet)) return false;
        if (f.vegType != null && d.veg_type != f.vegType) return false;
        for (String item : f.excludeAllergens) {
            if (d.allergens.contains(item)) return false;
        }
        if (!inRange(d.price, f.minPrice, f.maxPrice)
            || !meetsRating(d.rating, f.minDishRating)) return false;
        if ((f.minSpice != null || f.maxSpice != null)
            && (!inRange(d.spice_level, f.minSpice, f.maxSpice)
                || d.spice_level < 0 || d.spice_level > 5)) return false;
        return f.maxEtaMinutes == null || (d.etaMinutes != null && d.etaMinutes <= f.maxEtaMinutes);
    }

    private static String normalized(String value) {
        return value.toLowerCase().replaceAll('[^a-z0-9]+',' ').trim().replace('biriyani','biryani')
            .replace('groundnut','peanut').replace('panir','paneer').replace('chikki','chiki');
    }

    public List<Restaurant> searchRestaurants(String queryText) {
        return searchRestaurants(queryText, new Filters());
    }

    public List<Restaurant> searchRestaurants(String queryText, Filters f) {
        validateFilters(f);
        if (queryText != null && queryText.length() > 80) {
            throw new InvalidInputException('Query exceeds 80 characters');
        }
        String term = String.isBlank(queryText) ? '' : normalized(queryText);
        List<Restaurant> results = new List<Restaurant>();
        if (term == '' && String.isNotBlank(queryText)) return results;
        for (Restaurant r : openRestaurants.values()) {
            if (!matchesRestaurant(r, f)) continue;
            Boolean restaurantMatch = term == '' || normalized(r.name).contains(term)
                || normalized(r.cuisine).contains(term);
            r.matchingDishes = new List<Dish>();
            Boolean found = false;
            Integer fastest = null;
            for (Dish d : menus.get(r.id)) {
                if (!restaurantMatch && !normalized(d.name).contains(term)) continue;
                if (!matchesDish(d, f)) continue;
                r.matchingDishes.add(d);
                found = true;
                if (d.etaMinutes != null && (fastest == null || d.etaMinutes < fastest)) {
                    fastest = d.etaMinutes;
                }
            }
            if (found) {
                r.fastestEtaMinutes = fastest;
                results.add(r);
            }
        }
        // Keep caller edits and subsequent searches isolated from earlier results.
        return (List<Restaurant>)JSON.deserialize(JSON.serialize(results), List<Restaurant>.class);
    }

    public List<Dish> getMenu(String restaurantId) {
        return getMenu(restaurantId, new Filters());
    }

    public List<Dish> getMenu(String restaurantId, Filters f) {
        validateFilters(f);
        if (!validRestaurantId(restaurantId)) throw new InvalidInputException('Invalid restaurant ID');
        if (!menus.containsKey(restaurantId)) throw new UnavailableException('Restaurant unavailable');
        List<Dish> results = new List<Dish>();
        if (matchesRestaurant(openRestaurants.get(restaurantId), f)) {
            for (Dish d : menus.get(restaurantId)) {
                if (matchesDish(d, f)) results.add(d);
            }
        }
        return (List<Dish>)JSON.deserialize(JSON.serialize(results), List<Dish>.class);
    }
}
