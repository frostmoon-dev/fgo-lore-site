// FGO Archive asset catalog & gallery pickers for MoonPaper.
// Curated portraits & signature scenes are bundled locally as lightweight WebP;
// the full 261-scene library and 135 mood-tagged BGM tracks stream from
// frostmoon-dev/fgo-bot-garden via immutable jsDelivr CDN URLs.
import { $, $$, esc, openDialog } from "./ui.js";

export const FGO_CDN_BASE = "https://cdn.jsdelivr.net/gh/frostmoon-dev/fgo-bot-garden@77fb2cda6bc35609d19600e0cb537194433b212a/public";

export const FGO_PORTRAITS = [
  { key: "morgan", name: "Morgan", subtitle: "Berserker · Fairy Britain", url: "assets/portraits/morgan.webp" },
  { key: "bb", name: "BB", subtitle: "Moon Cancer · SE.RA.PH", url: "assets/portraits/bb.webp" },
  { key: "oberon", name: "Oberon", subtitle: "Pretender · Fairy Britain", url: "assets/portraits/oberon.webp" },
  { key: "jeanne-alter", name: "Jeanne Alter", subtitle: "Avenger · Orleans", url: "assets/portraits/jeanne-alter.webp" },
  { key: "castoria", name: "Castoria", subtitle: "Caster · Avalon le Fae", url: "assets/portraits/castoria.webp" },
  { key: "ereshkigal", name: "Ereshkigal", subtitle: "Lancer · Kur", url: "assets/portraits/ereshkigal.webp" },
  { key: "gilgamesh", name: "Gilgamesh", subtitle: "Archer · Uruk", url: "assets/portraits/gilgamesh.webp" },
  { key: "ishtar", name: "Ishtar", subtitle: "Archer · Babylonia", url: "assets/portraits/ishtar.webp" },
  { key: "meltryllis", name: "Meltryllis", subtitle: "Alter Ego · SE.RA.PH", url: "assets/portraits/meltryllis.webp" },
  { key: "kiara", name: "Kiara", subtitle: "Alter Ego · SE.RA.PH", url: "assets/portraits/kiara.webp" },
  { key: "muramasa", name: "Muramasa", subtitle: "Saber · Swordsmith", url: "assets/portraits/muramasa.webp" },
  { key: "hans", name: "Hans", subtitle: "Caster · Fairy-Tale Author", url: "assets/portraits/hans.webp" },
];

export const FGO_BG_CATEGORIES = [
  "All",
  "Curated",
  "Chaldea",
  "Castles & Halls",
  "Nature & Skies",
  "Cities & Towns",
  "Interiors & Studies",
  "Coast & Camps",
  "Ruins & Myth",
  "Fantasy & Night",
];

const RAW_BGS = [["my_room_night", "My Room — Night", "Chaldea", "Private quarters in Chaldea, lights dimmed for the night", "assets/backgrounds/chaldea-my-room-night.webp"], ["my_room", "My Room — Day", "Chaldea", "Private quarters in Chaldea with desk and holo-screen", "assets/backgrounds/chaldea-my-room.webp"], ["my_room_screen", "My Room — Screen On", "Chaldea", "Private quarters in Chaldea, terminal monitor illuminated", "chaldea/my_room_screen.png"], ["chaldea_corridor", "Chaldea Corridor", "Chaldea", "White and blue security corridor inside Chaldea", "assets/backgrounds/chaldea-corridor.webp"], ["control_room", "Command Room", "Chaldea", "Chaldea's main command room overlooking CHALDEAS", "assets/backgrounds/chaldea-control-room.webp"], ["control_room_dark", "Command Room — Dark", "Chaldea", "Command room on minimal standby power", "chaldea/control_room_dark.png"], ["control_room_alert", "Command Room — Alert", "Chaldea", "Command room bathed in emergency alert lights", "chaldea/control_room_alert.png"], ["control_room_red", "Command Room — Red", "Chaldea", "Command room under crimson warning lighting", "chaldea/control_room_red.png"], ["control_room_fire", "Command Room — Fire", "Chaldea", "Command room engulfed in sparks and flame", "chaldea/control_room_fire.png"], ["control_room_fire_red", "Command Room — Blaze", "Chaldea", "Command room burning under crimson emergency lights", "chaldea/control_room_fire_red.png"], ["control_room_grey", "Command Room — Ruined", "Chaldea", "Silent, lifeless command room washed in grey", "chaldea/control_room_grey.png"], ["control_room_rayshift", "Command Room — Rayshift", "Chaldea", "Command room glowing with Rayshift energy", "chaldea/control_room_rayshift.png"], ["da_vinci_workshop", "Da Vinci's Workshop", "Chaldea", "Warm workshop filled with arcane instruments, paintings, and curios", "assets/backgrounds/chaldea-workshop.webp"], ["chaldea_outside", "Chaldea Exterior", "Chaldea", "Snowy Antarctic peaks outside Chaldea's mountain observatory", "assets/backgrounds/chaldea-outside.webp"], ["rayshift", "Rayshift Coffin Chamber", "Chaldea", "Rayshift chamber bathed in luminous blue light", "assets/backgrounds/chaldea-rayshift.webp"], ["chaldeas_blue", "CHALDEAS — Blue", "Chaldea", "The glowing blue globe of CHALDEAS", "chaldea/chaldeas_blue.png"], ["chaldeas_dark", "CHALDEAS — Dark", "Chaldea", "CHALDEAS darkened in eerie stillness", "chaldea/chaldeas_dark.png"], ["chaldeas_alert", "CHALDEAS — Alert", "Chaldea", "CHALDEAS chamber under emergency alarm", "chaldea/chaldeas_alert.png"], ["chaldeas_red", "CHALDEAS — Red", "Chaldea", "CHALDEAS glowing crimson", "chaldea/chaldeas_red.png"], ["chaldeas_fire", "CHALDEAS — Fire", "Chaldea", "CHALDEAS burning with solar flare", "chaldea/chaldeas_fire.png"], ["chaldeas_fire_red", "CHALDEAS — Scorched", "Chaldea", "CHALDEAS ablaze in crimson fire", "chaldea/chaldeas_fire_red.png"], ["chaldeas_grey", "CHALDEAS — Bleached", "Chaldea", "CHALDEAS bleached cold and grey", "chaldea/chaldeas_grey.png"], ["chaldeas_rayshift", "CHALDEAS — Rayshift", "Chaldea", "CHALDEAS opening a Rayshift gate", "chaldea/chaldeas_rayshift.png"], ["meadow_day", "Meadow — Day", "Nature & Skies", "rolling green meadow with a lone tree on a gentle hill (day)", "97.png"], ["meadow_sunset", "Meadow — Sunset", "Nature & Skies", "rolling green meadow with a lone tree on a gentle hill (sunset)", "98.png"], ["meadow_night", "Meadow — Night", "Nature & Skies", "rolling green meadow with a lone tree on a gentle hill (night)", "99.png"], ["meadow_dawn", "Meadow — Dawn", "Nature & Skies", "rolling green meadow with a lone tree on a gentle hill, violet morning light over wildflowers", "101.png"], ["meadow_crashed_capsule", "Meadow — Crashed Capsule", "Nature & Skies", "rolling green meadow with a lone tree on a gentle hill, a white-and-blue capsule half-buried in a fresh crater", "100.png"], ["meadow_stream_day", "Meadow — Stream", "Nature & Skies", "rolling green meadow with a lone tree on a gentle hill, a winding stream and scattered trees under a bright sky", "356.png"], ["meadow_star_trails", "Meadow — Star Trails", "Nature & Skies", "rolling green meadow with a lone tree on a gentle hill, at night, stars wheeling in long trails overhead", "357.png"], ["meadow_blinding_light", "Meadow — Blinding Light", "Nature & Skies", "rolling green meadow with a lone tree on a gentle hill, everything washed out by a blinding white glare", "321.png"], ["above_clouds_day", "Above the Clouds — Day", "Nature & Skies", "high above the clouds, the curve of the Earth below (day)", "102.png"], ["above_clouds_sunset", "Above the Clouds — Sunset", "Nature & Skies", "high above the clouds, the curve of the Earth below (sunset)", "103.png"], ["above_clouds_night", "Above the Clouds — Night", "Nature & Skies", "high above the clouds, the curve of the Earth below (night)", "104.png"], ["sky_day", "Open Sky — Day", "Nature & Skies", "nothing but open sky and clouds (day)", "261.png"], ["sky_sunset", "Open Sky — Sunset", "Nature & Skies", "nothing but open sky and clouds (sunset)", "262.png"], ["sky_night", "Open Sky — Night", "Nature & Skies", "nothing but open sky and clouds (night)", "263.png"], ["wasteland_day", "Wasteland — Day", "Nature & Skies", "dry, cracked wasteland of scrub with distant mountains (day)", "125.png"], ["wasteland_sunset", "Wasteland — Sunset", "Nature & Skies", "dry, cracked wasteland of scrub with distant mountains (sunset)", "126.png"], ["wasteland_night", "Wasteland — Night", "Nature & Skies", "dry, cracked wasteland of scrub with distant mountains (night)", "127.png"], ["wasteland_rocks_day", "Wasteland — Rocks, Day", "Nature & Skies", "dry, cracked wasteland of scrub with distant mountains, boulders in the foreground, by day", "128.png"], ["wasteland_rocks_sunset", "Wasteland — Rocks, Sunset", "Nature & Skies", "dry, cracked wasteland of scrub with distant mountains, boulders in the foreground, at sunset", "129.png"], ["wasteland_rocks_night", "Wasteland — Rocks, Night", "Nature & Skies", "dry, cracked wasteland of scrub with distant mountains, boulders in the foreground, at night", "130.png"], ["frontier_desert_day", "Frontier Desert — Day", "Nature & Skies", "Wild West desert of cacti and red mesas, a broken covered wagon (day)", "131.png"], ["frontier_desert_sunset", "Frontier Desert — Sunset", "Nature & Skies", "Wild West desert of cacti and red mesas, a broken covered wagon (sunset)", "132.png"], ["frontier_desert_night", "Frontier Desert — Night", "Nature & Skies", "Wild West desert of cacti and red mesas, a broken covered wagon (night)", "133.png"], ["dunes_day", "Sand Dunes — Day", "Nature & Skies", "endless golden sand dunes (day)", "276.png"], ["dunes_sandstorm", "Sand Dunes — Sandstorm", "Nature & Skies", "endless golden sand dunes, the sun dimmed by a sandstorm", "277.png"], ["dunes_night", "Sand Dunes — Night", "Nature & Skies", "endless golden sand dunes (night)", "278.png"], ["scorched_land_day", "Scorched Land — Day", "Nature & Skies", "cracked, scorched earth with small fires burning and a dead tree (day)", "264.png"], ["scorched_land_sunset", "Scorched Land — Sunset", "Nature & Skies", "cracked, scorched earth with small fires burning and a dead tree (sunset)", "265.png"], ["scorched_land_night", "Scorched Land — Night", "Nature & Skies", "cracked, scorched earth with small fires burning and a dead tree (night)", "266.png"], ["crater_plain_day", "Crater Plain — Day", "Nature & Skies", "plain pocked with huge craters, seen from a rocky ledge (day)", "267.png"], ["crater_plain_sunset", "Crater Plain — Sunset", "Nature & Skies", "plain pocked with huge craters, seen from a rocky ledge (sunset)", "268.png"], ["crater_plain_night", "Crater Plain — Night", "Nature & Skies", "plain pocked with huge craters, seen from a rocky ledge (night)", "269.png"], ["snowfield_day", "Snowfield — Day", "Nature & Skies", "snowy plain ringed by pine trees and mountains (day)", "206.png"], ["snowfield_dawn", "Snowfield — Dawn", "Nature & Skies", "snowy plain ringed by pine trees and mountains, pink dawn light on the snow", "207.png"], ["snowfield_night", "Snowfield — Night", "Nature & Skies", "snowy plain ringed by pine trees and mountains (night)", "208.png"], ["snowfield_blizzard", "Snowfield — Blizzard", "Nature & Skies", "snowy plain ringed by pine trees and mountains, in a blizzard", "209.png"], ["snowfield_blizzard_night", "Snowfield — Blizzard, Night", "Nature & Skies", "snowy plain ringed by pine trees and mountains, in a blizzard at night", "210.png"], ["aurora_lake_night", "Aurora Lake", "Nature & Skies", "the northern lights over a frozen lake and pines at night", "assets/backgrounds/aurora-lake-night.webp"], ["forest_day", "Forest — Day", "Nature & Skies", "deep forest of moss and old trees, sunbeams through the leaves", "137.png"], ["forest_evening", "Forest — Evening", "Nature & Skies", "deep forest of moss and old trees (evening)", "138.png"], ["forest_night", "Forest — Night", "Nature & Skies", "deep forest of moss and old trees (night)", "139.png"], ["forest_camp_day", "Forest — Camp, Day", "Nature & Skies", "deep forest of moss and old trees, a pile of firewood in a clearing, by day", "134.png"], ["forest_camp_evening", "Forest — Camp, Evening", "Nature & Skies", "deep forest of moss and old trees, a pile of firewood in a clearing, in the evening", "135.png"], ["forest_campfire_night", "Forest — Campfire, Night", "Nature & Skies", "deep forest of moss and old trees, a small campfire burning in the dark", "136.png"], ["giant_forest_day", "Giant Forest — Day", "Nature & Skies", "forest of giant ancient trees around a fallen trunk (day)", "141.png"], ["giant_forest_evening", "Giant Forest — Evening", "Nature & Skies", "forest of giant ancient trees around a fallen trunk (evening)", "142.png"], ["giant_forest_night", "Giant Forest — Night", "Nature & Skies", "forest of giant ancient trees around a fallen trunk (night)", "143.png"], ["jungle_day", "Jungle — Day", "Nature & Skies", "dense tropical jungle of palms and red flowers (day)", "323.png"], ["jungle_sunset", "Jungle — Sunset", "Nature & Skies", "dense tropical jungle of palms and red flowers (sunset)", "324.png"], ["jungle_night", "Jungle — Night", "Nature & Skies", "dense tropical jungle of palms and red flowers (night)", "325.png"], ["jungle_waterfall_day", "Jungle Waterfall — Day", "Nature & Skies", "jungle waterfall pouring into a clear turquoise pool (day)", "326.png"], ["jungle_waterfall_sunset", "Jungle Waterfall — Sunset", "Nature & Skies", "jungle waterfall pouring into a clear turquoise pool (sunset)", "327.png"], ["jungle_waterfall_night", "Jungle Waterfall — Night", "Nature & Skies", "jungle waterfall pouring into a clear turquoise pool (night)", "328.png"], ["green_mountains_day", "Green Mountains — Day", "Nature & Skies", "rocky mountains patched with green under an open sky (day)", "329.png"], ["green_mountains_sunset", "Green Mountains — Sunset", "Nature & Skies", "rocky mountains patched with green under an open sky (sunset)", "330.png"], ["green_mountains_night", "Green Mountains — Night", "Nature & Skies", "rocky mountains patched with green under an open sky (night)", "331.png"], ["cloud_mountains_day", "Sea of Clouds — Day", "Nature & Skies", "green mountains rising out of a sea of clouds (day)", "270.png"], ["cloud_mountains_sunset", "Sea of Clouds — Sunset", "Nature & Skies", "green mountains rising out of a sea of clouds (sunset)", "271.png"], ["cloud_mountains_night", "Sea of Clouds — Night", "Nature & Skies", "green mountains rising out of a sea of clouds (night)", "272.png"], ["stone_spires_day", "Stone Spires — Day", "Nature & Skies", "towering stone spires rising from the clouds (day)", "273.png"], ["stone_spires_sunset", "Stone Spires — Sunset", "Nature & Skies", "towering stone spires rising from the clouds (sunset)", "274.png"], ["stone_spires_night", "Stone Spires — Night", "Nature & Skies", "towering stone spires rising from the clouds (night)", "275.png"], ["jagged_peaks_day", "Jagged Peaks — Day", "Nature & Skies", "jagged rocky peaks (day)", "252.png"], ["jagged_peaks_storm", "Jagged Peaks — Thunderstorm", "Nature & Skies", "jagged rocky peaks, lightning striking all around", "256.png"], ["volcano", "Volcano", "Nature & Skies", "volcanic mountains running with lava", "251.png"], ["sakura_valley_day", "Cherry Blossom Valley — Day", "Nature & Skies", "river valley with a great cherry tree in full bloom (day)", "244.png"], ["sakura_valley_mist", "Cherry Blossom Valley — Mist", "Nature & Skies", "river valley with a great cherry tree in full bloom, a strange violet mist on the ground", "245.png"], ["sakura_valley_night", "Cherry Blossom Valley — Night", "Nature & Skies", "river valley with a great cherry tree in full bloom (night)", "246.png"], ["beach_day", "Beach — Day", "Coast & Camps", "white sand beach along a wooded coast (day)", "161.png"], ["beach_sunset", "Beach — Sunset", "Coast & Camps", "white sand beach along a wooded coast (sunset)", "162.png"], ["beach_night", "Beach — Night", "Coast & Camps", "white sand beach along a wooded coast (night)", "163.png"], ["beach_bonfire_night", "Beach — Bonfire, Night", "Coast & Camps", "white sand beach along a wooded coast, a bonfire on the sand at night", "164.png"], ["beach_rain", "Beach — Rain", "Coast & Camps", "white sand beach along a wooded coast, in pouring rain", "165.png"], ["beach_cloudy", "Beach — Cloudy", "Coast & Camps", "white sand beach along a wooded coast, under a grey, overcast sky", "166.png"], ["tropical_beach_day", "Tropical Beach", "Coast & Camps", "tropical beach of turquoise water and palms, a thatched shelter", "362.png"], ["rocky_beach", "Rocky Beach", "Coast & Camps", "grey rocky beach with wooden boats pulled up on the sand", "257.png"], ["coastal_cliffs", "Coastal Cliffs", "Coast & Camps", "rocky cliffs above a sea cove", "253.png"], ["stormy_shore", "Stormy Shore", "Coast & Camps", "grey shore under a stormy sky", "333.png"], ["stormy_shore_sunset", "Stormy Shore — Sunset", "Coast & Camps", "grey shore under a stormy sky (sunset)", "337.png"], ["stormy_shore_night", "Stormy Shore — Night", "Coast & Camps", "grey shore under a stormy sky (night)", "338.png"], ["statue_shore", "Stormy Shore — Statue", "Coast & Camps", "grey shore under a stormy sky, a giant broken statue of a woman rising from the waves", "334.png"], ["statue_shore_sunset", "Stormy Shore — Statue, Sunset", "Coast & Camps", "grey shore under a stormy sky, a giant broken statue of a woman rising from the waves, at sunset", "339.png"], ["statue_shore_night", "Stormy Shore — Statue, Night", "Coast & Camps", "grey shore under a stormy sky, a giant broken statue of a woman rising from the waves, at night", "340.png"], ["winged_statue_shore", "Stormy Shore — Winged Statue", "Coast & Camps", "grey shore under a stormy sky, a giant broken winged statue in the surf", "335.png"], ["winged_statue_shore_sunset", "Stormy Shore — Winged Statue, Sunset", "Coast & Camps", "grey shore under a stormy sky, a giant broken winged statue in the surf, at sunset", "341.png"], ["winged_statue_shore_night", "Stormy Shore — Winged Statue, Night", "Coast & Camps", "grey shore under a stormy sky, a giant broken winged statue in the surf, at night", "342.png"], ["staff_statue_shore", "Stormy Shore — Statue with Staff", "Coast & Camps", "grey shore under a stormy sky, a giant broken statue holding a staff, in the surf", "336.png"], ["staff_statue_shore_sunset", "Stormy Shore — Statue with Staff, Sunset", "Coast & Camps", "grey shore under a stormy sky, a giant broken statue holding a staff, at sunset", "343.png"], ["staff_statue_shore_night", "Stormy Shore — Statue with Staff, Night", "Coast & Camps", "grey shore under a stormy sky, a giant broken statue holding a staff, at night", "344.png"], ["ship_deck_day", "Ship's Deck — Day", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern (day)", "170.png"], ["ship_deck_sunset", "Ship's Deck — Sunset", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern (sunset)", "171.png"], ["ship_deck_night", "Ship's Deck — Night", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern (night)", "172.png"], ["ship_deck_island_day", "Ship's Deck — Island, Day", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern, an island on the horizon, by day", "173.png"], ["ship_deck_island_sunset", "Ship's Deck — Island, Sunset", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern, an island on the horizon, at sunset", "174.png"], ["ship_deck_island_night", "Ship's Deck — Island, Night", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern, an island on the horizon, at night", "175.png"], ["ship_deck_other_ship_day", "Ship's Deck — Another Ship, Day", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern, another ship sailing alongside, by day", "176.png"], ["ship_deck_other_ship_sunset", "Ship's Deck — Another Ship, Sunset", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern, another ship sailing alongside, at sunset", "177.png"], ["ship_deck_other_ship_night", "Ship's Deck — Another Ship, Night", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern, another ship sailing alongside, at night", "178.png"], ["ship_deck_storm", "Ship's Deck — Storm", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern, lashed by a storm, lightning and huge waves", "167.png"], ["ship_deck_storm_ghost_ship", "Ship's Deck — Storm, Ghost Ship", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern, lashed by a storm, a ghostly ship in the lightning", "169.png"], ["ship_deck_rainbow", "Ship's Deck — Rainbow", "Coast & Camps", "the main deck of a wooden sailing ship, cannons and the stairs to the stern, a rainbow over calm sea", "179.png"], ["ship_bow_day", "Ship's Bow — Day", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead (day)", "183.png"], ["ship_bow_sunset", "Ship's Bow — Sunset", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead (sunset)", "184.png"], ["ship_bow_night", "Ship's Bow — Night", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead (night)", "185.png"], ["ship_bow_island_day", "Ship's Bow — Island, Day", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead, an island on the horizon, by day", "186.png"], ["ship_bow_island_sunset", "Ship's Bow — Island, Sunset", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead, an island on the horizon, at sunset", "187.png"], ["ship_bow_other_ship_day", "Ship's Bow — Another Ship, Day", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead, another ship close by, by day", "189.png"], ["ship_bow_other_ship_sunset", "Ship's Bow — Another Ship, Sunset", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead, another ship close by, at sunset", "190.png"], ["ship_bow_other_ship_night", "Ship's Bow — Another Ship, Night", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead, another ship close by, at night", "191.png"], ["ship_bow_storm", "Ship's Bow — Storm", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead, plunging through a storm, lightning and huge waves", "180.png"], ["ship_bow_storm_ghost_ship", "Ship's Bow — Storm, Ghost Ship", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead, plunging through a storm, a ghostly ship in the lightning", "182.png"], ["ship_bow_rainbow", "Ship's Bow — Rainbow", "Coast & Camps", "the bow of a sailing ship under full sail, open sea ahead, a rainbow over calm sea", "192.png"], ["army_camp_day", "Army Camp — Day", "Coast & Camps", "camp of canvas tents in a green valley below cliffs (day)", "150.png"], ["army_camp_sunset", "Army Camp — Sunset", "Coast & Camps", "camp of canvas tents in a green valley below cliffs (sunset)", "151.png"], ["army_camp_night", "Army Camp — Night", "Coast & Camps", "camp of canvas tents in a green valley below cliffs, a campfire burning at night", "152.png"], ["army_camp_night_dark", "Army Camp — Night, Fire Out", "Coast & Camps", "camp of canvas tents in a green valley below cliffs, at night, the campfire out", "153.png"], ["army_camp_banner_day", "Army Camp — Banner, Day", "Coast & Camps", "camp of canvas tents in a green valley below cliffs, a red banner with a white cross, by day", "154.png"], ["army_camp_banner_sunset", "Army Camp — Banner, Sunset", "Coast & Camps", "camp of canvas tents in a green valley below cliffs, a red banner with a white cross, at sunset", "155.png"], ["army_camp_banner_night", "Army Camp — Banner, Night", "Coast & Camps", "camp of canvas tents in a green valley below cliffs, a red banner with a white cross, a campfire at night", "156.png"], ["army_camp_banner_night_dark", "Army Camp — Banner, Night, Fire Out", "Coast & Camps", "camp of canvas tents in a green valley below cliffs, a red banner with a white cross, at night, the campfire out", "157.png"], ["command_tent", "Command Tent — Map", "Coast & Camps", "inside a command tent: a table, candles, axes and halberds, a map pinned to the canvas", "158.png"], ["command_tent_plain", "Command Tent", "Coast & Camps", "inside a command tent: a table, candles, axes and halberds", "159.png"], ["barracks_tent", "Barracks Tent", "Coast & Camps", "inside a large tent of camp beds and drying laundry", "160.png"], ["desert_camp", "Desert Camp", "Coast & Camps", "canvas tents pitched on desert sand", "322.png"], ["throne_room", "Throne Room — Weapon Racks", "Castles & Halls", "domed palace throne room of gold walls and a long red carpet, weapon racks along the walls", "144.png"], ["throne_room_plain", "Throne Room", "Castles & Halls", "domed palace throne room of gold walls and a long red carpet", "145.png"], ["throne_room_halloween", "Throne Room — Halloween Feast", "Castles & Halls", "domed palace throne room of gold walls and a long red carpet, decked out for a Halloween feast, pumpkins and a laden table", "146.png"], ["throne_room_flags", "Throne Room — American Flags", "Castles & Halls", "domed palace throne room of gold walls and a long red carpet, green walls hung with American flags", "148.png"], ["dark_throne_room", "Dark Throne Room", "Castles & Halls", "dark throne room guarded by armoured knight statues, lit by torches", "assets/backgrounds/dark-throne-room.webp"], ["imperial_throne_hall", "Imperial Throne Hall", "Castles & Halls", "Chinese imperial throne hall of red lacquer and gold", "149.png"], ["palace_corridor", "Palace Corridor", "Castles & Halls", "long palace corridor of gold-trimmed walls and lamps", "124.png"], ["castle_battlements_day", "Castle Battlements — Day", "Castles & Halls", "on a castle's stone battlements overlooking green plains (day)", "213.png"], ["castle_battlements_sunset", "Castle Battlements — Sunset", "Castles & Halls", "on a castle's stone battlements overlooking green plains (sunset)", "214.png"], ["castle_battlements_night", "Castle Battlements — Night", "Castles & Halls", "on a castle's stone battlements overlooking green plains (night)", "215.png"], ["demon_gate_red", "Demon Gate — Red", "Castles & Halls", "palace wall around a huge carved demon-face gate (red)", "258.png"], ["demon_gate_blue", "Demon Gate — Blue", "Castles & Halls", "palace wall around a huge carved demon-face gate (blue)", "259.png"], ["demon_gate_green", "Demon Gate — Green", "Castles & Halls", "palace wall around a huge carved demon-face gate (green)", "260.png"], ["city_wall_day", "Holy City Wall — Day", "Castles & Halls", "towering white walls of a holy city, refugee tents at their foot (day)", "279.png"], ["city_wall_campfires_day", "Holy City Wall — Campfires", "Castles & Halls", "towering white walls of a holy city, refugee tents at their foot, small campfires among the tents, by day", "280.png"], ["city_wall_smoke", "Holy City Wall — Smoke", "Castles & Halls", "towering white walls of a holy city, refugee tents at their foot, a column of smoke rising behind the wall", "281.png"], ["city_wall_sunset", "Holy City Wall — Sunset", "Castles & Halls", "towering white walls of a holy city, refugee tents at their foot (sunset)", "282.png"], ["city_wall_night", "Holy City Wall — Night", "Castles & Halls", "towering white walls of a holy city, refugee tents at their foot (night)", "283.png"], ["city_wall_glowing_night", "Holy City Wall — Glowing", "Castles & Halls", "towering white walls of a holy city, refugee tents at their foot, the walls glowing bright blue at night", "284.png"], ["white_city_day", "White City — Day", "Castles & Halls", "white castle city of spires behind its walls (day)", "285.png"], ["white_city_sunset", "White City — Sunset", "Castles & Halls", "white castle city of spires behind its walls (sunset)", "286.png"], ["white_city_night", "White City — Night", "Castles & Halls", "white castle city of spires behind its walls (night)", "287.png"], ["white_castle_corridor", "White Castle — Corridor", "Castles & Halls", "white castle of blue banners and marble, a bright corridor hung with blue banners", "301.png"], ["white_castle_throne", "White Castle — Throne Hall", "Castles & Halls", "white castle of blue banners and marble, a throne hall with a tall throne between blue banners", "303.png"], ["white_castle_throne_void", "White Castle — Throne in the Light", "Castles & Halls", "white castle of blue banners and marble, the tall throne alone in a void of white light", "304.png"], ["white_castle_courtyard", "White Castle — Courtyard", "Castles & Halls", "white castle of blue banners and marble, a courtyard with a fountain under the spires", "305.png"], ["white_castle_courtyard_2", "White Castle — Courtyard, Other View", "Castles & Halls", "white castle of blue banners and marble, a courtyard with a fountain, seen from another spot", "306.png"], ["white_castle_courtyard_burning", "White Castle — Courtyard, Burning", "Castles & Halls", "white castle of blue banners and marble, the courtyard burning, smoke over the spires", "307.png"], ["white_castle_courtyard_blast", "White Castle — Courtyard, Blast", "Castles & Halls", "white castle of blue banners and marble, a blinding golden blast over the courtyard", "308.png"], ["egyptian_temple_avenue", "Egyptian Temple — Avenue", "Castles & Halls", "Egyptian temple of pharaoh statues and carved walls, an avenue of statues leading to a pyramid under blue sky", "299.png"], ["egyptian_temple_sky", "Egyptian Temple — Looking Up", "Castles & Halls", "Egyptian temple of pharaoh statues and carved walls, looking up at the statues against the sky", "320.png"], ["egyptian_temple_chamber", "Egyptian Temple — Inner Chamber", "Castles & Halls", "Egyptian temple of pharaoh statues and carved walls, a dark inner chamber guarded by statues", "298.png"], ["egyptian_throne_hall", "Egyptian Temple — Throne Hall", "Castles & Halls", "Egyptian temple of pharaoh statues and carved walls, a golden throne hall at the top of a great stair", "300.png"], ["colosseum", "Colosseum", "Castles & Halls", "Roman colosseum arena packed with spectators", "204.png"], ["pierced_mansion", "Pierced Mansion", "Castles & Halls", "grey neoclassical mansion with dragon statues, run through by a giant red spear", "205.png"], ["ancient_hall", "Ancient Hall", "Castles & Halls", "grey stone temple hall of carved pillars before a doorway", "202.png"], ["ancient_hall_bones", "Ancient Hall — Bones", "Castles & Halls", "grey stone temple hall of carved pillars before a doorway, bones scattered on the floor", "201.png"], ["stone_corridor", "Stone Corridor", "Castles & Halls", "white stone corridor with stairs and an archway", "203.png"], ["crystal_ruin", "Crystal Ruin", "Castles & Halls", "blue crystal monoliths in a ruined round hall open to the sky", "302.png"], ["crystal_throne_hall", "Crystal Throne Hall", "Castles & Halls", "blue crystal throne hall under an ice chandelier", "assets/backgrounds/crystal-throne-hall.webp"], ["dungeon_chamber", "Dungeon — Chamber", "Ruins & Myth", "torch-lit stone dungeon, a chamber with an arched doorway", "193.png"], ["dungeon_tunnel", "Dungeon — Tunnel", "Ruins & Myth", "torch-lit stone dungeon, a damp tunnel", "197.png"], ["dungeon_cell", "Dungeon — Cell", "Ruins & Myth", "torch-lit stone dungeon, a dim cell with a bench, shackles and candles", "361.png"], ["prison_corridor", "Dungeon — Prison Corridor", "Ruins & Myth", "torch-lit stone dungeon, a corridor of barred cells and hanging chains", "216.png"], ["dark_stone_chamber", "Dark Stone Chamber", "Ruins & Myth", "empty round stone chamber in darkness, one small door", "230.png"], ["green_vault", "Green Vault", "Ruins & Myth", "dark vault of pillars lit an eerie green", "234.png"], ["cliff_village_day", "Cliffside Village — Day", "Cities & Towns", "village of stone houses climbing a mountainside (day)", "288.png"], ["cliff_village_ruined", "Cliffside Village — Ruined", "Cities & Towns", "village of stone houses climbing a mountainside, smoke rising from broken houses", "289.png"], ["cliff_village_sunset", "Cliffside Village — Sunset", "Cities & Towns", "village of stone houses climbing a mountainside (sunset)", "290.png"], ["cliff_village_sunset_close", "Cliffside Village — Sunset, Close", "Cities & Towns", "village of stone houses climbing a mountainside, seen from closer, at sunset", "291.png"], ["cliff_village_night", "Cliffside Village — Night", "Cities & Towns", "village of stone houses climbing a mountainside, windows lit at night", "292.png"], ["cliff_village_night_dark", "Cliffside Village — Night, Dark", "Cities & Towns", "village of stone houses climbing a mountainside, at night, every light out", "294.png"], ["cliff_village_burning", "Cliffside Village — Burning", "Cities & Towns", "village of stone houses climbing a mountainside, houses burning in the night", "293.png"], ["river_village_day", "Cliffside Village — Riverside, Day", "Cities & Towns", "village of stone houses climbing a mountainside, beside a river, by day", "295.png"], ["river_village_sunset", "Cliffside Village — Riverside, Sunset", "Cities & Towns", "village of stone houses climbing a mountainside, beside a river, at sunset", "296.png"], ["river_village_night", "Cliffside Village — Riverside, Night", "Cities & Towns", "village of stone houses climbing a mountainside, beside a river, at night", "297.png"], ["edo_street_day", "Old Japanese Town — Day", "Cities & Towns", "wide street of old Japanese walls and gates, a pagoda beyond (day)", "247.png"], ["edo_street_mist", "Old Japanese Town — Mist", "Cities & Towns", "wide street of old Japanese walls and gates, a pagoda beyond, filled with a strange violet mist", "248.png"], ["edo_street_sunset", "Old Japanese Town — Sunset", "Cities & Towns", "wide street of old Japanese walls and gates, a pagoda beyond (sunset)", "249.png"], ["crimson_temple_gate_night", "Crimson Temple Gate", "Cities & Towns", "great red temple gate under an eerie crimson night sky", "250.png"], ["ruined_village", "Ruined Village", "Cities & Towns", "run-down wooden village under grey skies", "254.png"], ["ruined_village_teahouse", "Ruined Village — Teahouse", "Cities & Towns", "run-down wooden village under grey skies, a thatched teahouse with a red parasol and benches", "255.png"], ["city_street_day", "City Street — Day", "Cities & Towns", "city avenue of glass skyscrapers (day)", "348.png"], ["city_street_sunset", "City Street — Sunset", "Cities & Towns", "city avenue of glass skyscrapers (sunset)", "349.png"], ["city_street_night", "City Street — Night", "Cities & Towns", "city avenue of glass skyscrapers (night)", "350.png"], ["city_towers_night", "City Towers", "Cities & Towns", "modern city of lit towers under a crescent moon at night", "217.png"], ["moon_over_city_night", "Moon over the City", "Cities & Towns", "huge moon hanging low over a city skyline at night", "assets/backgrounds/moon-over-city-night.webp"], ["balcony_city_night", "Balcony — Night", "Cities & Towns", "balcony with red pillars overlooking a city at night (night)", "218.png"], ["balcony_city_night_wide", "Balcony — Night, Wide", "Cities & Towns", "balcony with red pillars overlooking a city at night, a wider view of the skyline at night", "219.png"], ["balcony_city_night_cloudy", "Balcony — Night, Cloudy", "Cities & Towns", "balcony with red pillars overlooking a city at night, low clouds over the skyline at night", "220.png"], ["riverside_day", "Riverside Promenade — Day", "Cities & Towns", "riverside promenade under a red arched bridge (day)", "229.png"], ["riverside_night", "Riverside Promenade — Night", "Cities & Towns", "riverside promenade under a red arched bridge (night)", "238.png"], ["red_bridge_night", "Red Bridge", "Cities & Towns", "driving across a red steel bridge at night", "237.png"], ["harbor_night", "Harbor", "Cities & Towns", "container harbor at night, street lamps over empty docks", "232.png"], ["town_crossing_night", "Town at Night — Crossing", "Cities & Towns", "quiet town at night, a crossroads with shops still lit", "239.png"], ["back_alley_night", "Town at Night — Back Alley", "Cities & Towns", "quiet town at night, a narrow, grimy back alley", "240.png"], ["residential_street_night", "Town at Night — Residential Street", "Cities & Towns", "quiet town at night, houses and street lamps along a quiet road", "241.png"], ["park_night", "Park at Night", "Cities & Towns", "wooded park at night under a street lamp", "224.png"], ["mansion_gate_night", "Mansion Gate — Night", "Cities & Towns", "western-style mansion behind a high wall and wooden gate (night)", "242.png"], ["mansion_gate_burning", "Mansion Gate — Burning", "Cities & Towns", "western-style mansion behind a high wall and wooden gate, the mansion in flames behind the gate", "243.png"], ["mansion_courtyard_night", "Mansion Courtyard", "Cities & Towns", "courtyard of an old brick mansion at night", "235.png"], ["haunted_mansion_night", "Haunted Mansion", "Cities & Towns", "iron gates of a haunted mansion at night, fog and dead trees", "assets/backgrounds/haunted-mansion-night.webp"], ["ruined_city_day", "Ruined City — Day", "Cities & Towns", "ruined skyscrapers half-buried in a dusty wasteland (day)", "345.png"], ["ruined_city_sunset", "Ruined City — Sunset", "Cities & Towns", "ruined skyscrapers half-buried in a dusty wasteland (sunset)", "346.png"], ["ruined_city_night", "Ruined City — Night", "Cities & Towns", "ruined skyscrapers half-buried in a dusty wasteland (night)", "347.png"], ["rift_street", "Rift Street", "Cities & Towns", "ruined European street under a strange blue rift in the sky", "354.png"], ["apartment_entrance_night", "Apartment — Entrance, Night", "Interiors & Studies", "modern apartment, the entrance hall at night", "221.png"], ["apartment_kitchen", "Apartment — Kitchen", "Interiors & Studies", "modern apartment, a tidy kitchen with a fridge and wooden floor", "222.png"], ["apartment_kitchen_abandoned", "Apartment — Kitchen, Abandoned", "Interiors & Studies", "modern apartment, the kitchen dark and abandoned, the walls cracked", "223.png"], ["apartment_messy_kitchen", "Apartment — Messy Kitchen", "Interiors & Studies", "modern apartment, a cluttered dining kitchen piled with boxes and trash bags", "226.png"], ["modern_office", "Modern Office", "Interiors & Studies", "bright, minimal modern office with leather chairs", "236.png"], ["art_gallery", "Art Gallery", "Interiors & Studies", "long art gallery of framed paintings under a glass roof", "231.png"], ["underground_tunnel", "Underground Tunnel", "Interiors & Studies", "dark underground tunnel lit by rows of lamps", "233.png"], ["machine_hall", "Machine Hall", "Interiors & Studies", "vast hall of blue-lit machinery", "332.png"], ["halloween_town_night", "Halloween Town", "Fantasy & Night", "castle town at night hung with grinning pumpkin lanterns", "117.png"], ["halloween_party", "Halloween Party", "Fantasy & Night", "room decorated for a Halloween party: pumpkins, bats and ghosts", "358.png"], ["christmas_village", "Christmas Village", "Fantasy & Night", "snowy Christmas scene: a decorated tree, snowmen and presents", "211.png"], ["christmas_bedroom", "Christmas Bedroom", "Fantasy & Night", "cosy bedroom decorated for Christmas: a tree, a fireplace, garlands", "359.png"], ["new_year_room", "New Year Room", "Fantasy & Night", "Japanese room dressed for New Year: a golden screen, a kotatsu and decorations", "360.png"], ["candy_town", "Candy Town", "Fantasy & Night", "fairy-tale town of candy and gingerbread houses", "351.png"], ["crystal_forest", "Crystal Forest", "Fantasy & Night", "forest of ice crystals under wheeling star trails", "352.png"], ["darkness", "Darkness", "Fantasy & Night", "pitch darkness over a wooden floor", "227.png"], ["petal_light", "Petal Light", "Fantasy & Night", "dreamlike haze of pink light and falling petals", "228.png"], ["pillar_of_light", "Pillar of Light", "Fantasy & Night", "pillar of light over a sea of clouds, a white path leading to it", "309.png"], ["flash_blue_burst", "Battle Flash — Blue", "Fantasy & Night", "burst of light for a Noble Phantasm or a great clash, a blue burst crackling with lightning", "311.png"], ["flash_cyan_blast", "Battle Flash — Cyan", "Fantasy & Night", "burst of light for a Noble Phantasm or a great clash, a cyan explosion", "315.png"], ["flash_star", "Battle Flash — Star", "Fantasy & Night", "burst of light for a Noble Phantasm or a great clash, a violet star-shaped flash", "312.png"], ["flash_explosion", "Battle Flash — Explosion", "Fantasy & Night", "burst of light for a Noble Phantasm or a great clash, a fiery explosion cut by a blue beam", "314.png"], ["flash_clash", "Battle Flash — Clash", "Fantasy & Night", "burst of light for a Noble Phantasm or a great clash, sparks flying from crossed blades", "317.png"], ["flash_white", "Battle Flash — White", "Fantasy & Night", "burst of light for a Noble Phantasm or a great clash, a white flash with red embers", "318.png"], ["flash_golden_pillar", "Battle Flash — Golden Pillar", "Fantasy & Night", "burst of light for a Noble Phantasm or a great clash, a golden pillar of light over the white castle", "313.png"], ["flash_pyramid_blue", "Battle Flash — Pyramid, Blue", "Fantasy & Night", "burst of light for a Noble Phantasm or a great clash, a blue sun blazing over a pyramid between statues", "310.png"], ["flash_pyramid_gold", "Battle Flash — Pyramid, Gold", "Fantasy & Night", "burst of light for a Noble Phantasm or a great clash, a golden sunburst over a pyramid between statues", "316.png"], ["flash_pyramid_white", "Battle Flash — Pyramid, White", "Fantasy & Night", "burst of light for a Noble Phantasm or a great clash, a white blast over a pyramid", "319.png"]];

export const FGO_BACKGROUNDS = RAW_BGS.map(([key, label, category, desc, src]) => ({
  key,
  label,
  category,
  desc,
  local: src.startsWith("assets/"),
  url: src.startsWith("assets/") ? src : `${FGO_CDN_BASE}/assets/backgrounds/${src}`,
}));

export const FGO_MUSIC_MOODS = [
  { key: "off", label: "Off" },
  { key: "auto", label: "Auto (follow scene)" },
  { key: "theme", label: "Character theme" },
  { key: "calm", label: "Calm" },
  { key: "night", label: "Moonlit night" },
  { key: "mystery", label: "Mystery" },
  { key: "tender", label: "Tender" },
  { key: "sad", label: "Melancholy" },
  { key: "cheerful", label: "Cheerful" },
  { key: "playful", label: "Playful" },
  { key: "tense", label: "Tense" },
  { key: "dark", label: "Dark" },
  { key: "epic", label: "Epic" },
  { key: "battle", label: "Battle" },
  { key: "sea", label: "Sea" },
];

const RAW_TRACKS = [["amor-kana-colorful-destination.m4a", "Colorful Destination", "Amor Kana", ["calm"]], ["amor-kana-dancing-fairies.m4a", "Dancing Fairies", "Amor Kana", ["cheerful"]], ["amor-kana-drying-out-dreams.m4a", "Drying Out Dreams", "Amor Kana", ["mystery"]], ["amor-kana-fates-lamentation.m4a", "Fates Lamentation", "Amor Kana", ["sad"]], ["amor-kana-fleeting-dream-in-fog.m4a", "Fleeting Dream In Fog", "Amor Kana", ["mystery"]], ["amor-kana-gap-of-time.m4a", "Gap Of Time", "Amor Kana", ["mystery"]], ["amor-kana-gardenia.m4a", "Gardenia", "Amor Kana", ["calm"]], ["amor-kana-glass-on-the-water.m4a", "Glass On The Water", "Amor Kana", ["tender"]], ["amor-kana-holy-concert.m4a", "Holy Concert", "Amor Kana", ["epic"]], ["amor-kana-holy-night-of-heavy-snow.m4a", "Holy Night Of Heavy Snow", "Amor Kana", ["night"]], ["amor-kana-life-in-deep-green.m4a", "Life In Deep Green", "Amor Kana", ["calm"]], ["amor-kana-lone-world.m4a", "Lone World", "Amor Kana", ["sad"]], ["amor-kana-love-sakura.m4a", "Love Sakura", "Amor Kana", ["tender"]], ["amor-kana-ma-meno.m4a", "ma meno", "Amor Kana", ["mystery"]], ["amor-kana-mercury-town.m4a", "Mercury Town", "Amor Kana", ["mystery"]], ["amor-kana-night-of-the-world-tree.m4a", "Night Of The World Tree", "Amor Kana", ["night"]], ["amor-kana-norns.m4a", "NORNS", "Amor Kana", ["mystery"]], ["amor-kana-oblivion-of-the-full-moon.m4a", "Oblivion Of The Full Moon", "Amor Kana", ["night"]], ["amor-kana-ocean-of-the-heart.m4a", "Ocean Of The Heart", "Amor Kana", ["tender"]], ["amor-kana-ocean-of-the-heart-music-box.m4a", "Ocean Of The Heart(Music Box)", "Amor Kana", ["tender"]], ["amor-kana-pale-moon-drip.m4a", "Pale Moon Drip", "Amor Kana", ["night"]], ["amor-kana-sky-blue-rain.m4a", "Sky Blue Rain", "Amor Kana", ["sad"]], ["amor-kana-skyblue.m4a", "Skyblue", "Amor Kana", ["calm"]], ["amor-kana-tearful-moon.m4a", "Tearful Moon", "Amor Kana", ["sad"]], ["amor-kana-thoughts-on-amoonlit-night.m4a", "Thoughts On AMoonlit Night", "Amor Kana", ["night"]], ["amor-kana-to-the-angels-lost-their-wings-crystal.m4a", "To The Angels Lost Their Wings(Crystal)", "Amor Kana", ["sad"]], ["amor-kana-undying-moon.m4a", "Undying Moon", "Amor Kana", ["night"]], ["amor-kana-window-light.m4a", "Window Light", "Amor Kana", ["calm"]], ["came-lia-arrest.m4a", "Arrest", "CAMeLIA", ["battle"]], ["came-lia-dance-of-death.m4a", "Dance of death", "CAMeLIA", ["battle"]], ["came-lia-dinner-party.m4a", "Dinner Party", "CAMeLIA", ["playful"]], ["came-lia-gentle-nightmare.m4a", "Gentle Nightmare", "CAMeLIA", ["mystery"]], ["came-lia-gray-snow.m4a", "Gray Snow", "CAMeLIA", ["sad"]], ["came-lia-kakome-kakome.m4a", "Kakome Kakome", "CAMeLIA", ["dark"]], ["came-lia-like-a-machine.m4a", "like a machine", "CAMeLIA", ["tense"]], ["came-lia-loitering-alice.m4a", "Loitering Alice", "CAMeLIA", ["playful"]], ["came-lia-marine-blue.m4a", "Marine Blue", "CAMeLIA", ["calm"]], ["came-lia-moonlight.m4a", "Moonlight", "CAMeLIA", ["night"]], ["came-lia-shadow-chaser.m4a", "Shadow Chaser", "CAMeLIA", ["battle"]], ["came-lia-silent-eve.m4a", "silent eve", "CAMeLIA", ["sad"]], ["cnoc-aporia.m4a", "Aporia", "Cnoc", ["mystery"]], ["cnoc-autumn-rain-fall.m4a", "Autumn Rain Fall", "Cnoc", ["sad"]], ["cnoc-bird-cage.m4a", "Bird Cage", "Cnoc", ["tense"]], ["cnoc-bizarre-hunt.m4a", "Bizarre Hunt", "Cnoc", ["dark"]], ["cnoc-black-forest.m4a", "Black Forest", "Cnoc", ["dark"]], ["cnoc-blood-and-rust.m4a", "Blood And Rust", "Cnoc", ["dark"]], ["cnoc-bloodstain.m4a", "Bloodstain", "Cnoc", ["dark"]], ["cnoc-chasing.m4a", "Chasing", "Cnoc", ["battle"]], ["cnoc-children.m4a", "Children", "Cnoc", ["dark"]], ["cnoc-confrontation.m4a", "Confrontation", "Cnoc", ["battle"]], ["cnoc-curious-solidarity.m4a", "Curious Solidarity", "Cnoc", ["cheerful"]], ["cnoc-dead-end.m4a", "Dead End", "Cnoc", ["tense"]], ["cnoc-deceit.m4a", "Deceit", "Cnoc", ["tense"]], ["cnoc-demons-disposition.m4a", "Demons Disposition", "Cnoc", ["dark"]], ["cnoc-desert-on-the-moon.m4a", "Desert On The Moon", "Cnoc", ["night"]], ["cnoc-dqesque-continent.m4a", "DQesque Continent", "Cnoc", ["epic"]], ["cnoc-emergency.m4a", "Emergency", "Cnoc", ["battle"]], ["cnoc-endless-plain.m4a", "Endless Plain", "Cnoc", ["calm"]], ["cnoc-final-day.m4a", "Final Day", "Cnoc", ["dark"]], ["cnoc-floating-arcadia-piano.m4a", "Floating Arcadia(Piano)", "Cnoc", ["calm"]], ["cnoc-gray.m4a", "Gray", "Cnoc", ["sad"]], ["cnoc-heartbreak.m4a", "Heartbreak", "Cnoc", ["sad"]], ["cnoc-hollow-path.m4a", "Hollow Path", "Cnoc", ["mystery"]], ["cnoc-infection.m4a", "Infection", "Cnoc", ["tense"]], ["cnoc-into-the-unknown.m4a", "Into The Unknown", "Cnoc", ["mystery"]], ["cnoc-itrusted-you.m4a", "ITrusted You", "Cnoc", ["sad"]], ["cnoc-its-all-over.m4a", "Its All Over", "Cnoc", ["sad"]], ["cnoc-just-abad-feeling.m4a", "Just ABad Feeling", "Cnoc", ["tense"]], ["cnoc-mad-scientist.m4a", "Mad Scientist", "Cnoc", ["playful"]], ["cnoc-migraine.m4a", "Migraine", "Cnoc", ["tense"]], ["cnoc-nightmare.m4a", "Nightmare", "Cnoc", ["dark"]], ["cnoc-nostalgic-sea-piano-ver.m4a", "Nostalgic Sea(Piano Ver)", "Cnoc", ["sad"]], ["cnoc-ocean.m4a", "Ocean", "Cnoc", ["mystery"]], ["cnoc-prison.m4a", "Prison", "Cnoc", ["tense"]], ["cnoc-pursued-journey.m4a", "Pursued Journey", "Cnoc", ["battle"]], ["cnoc-repeating-pulse.m4a", "Repeating Pulse", "Cnoc", ["tense"]], ["cnoc-reverse-room.m4a", "Reverse Room", "Cnoc", ["mystery"]], ["cnoc-ringing-ears.m4a", "Ringing Ears", "Cnoc", ["tense"]], ["cnoc-ruins.m4a", "Ruins", "Cnoc", ["mystery"]], ["cnoc-run-the-warbeat-wasteland.m4a", "Run The Warbeat Wasteland", "Cnoc", ["battle"]], ["cnoc-small-fry-invasion.m4a", "Small Fry Invasion", "Cnoc", ["playful"]], ["cnoc-stagnant-water.m4a", "Stagnant Water", "Cnoc", ["mystery"]], ["cnoc-starved-man.m4a", "Starved Man", "Cnoc", ["dark"]], ["cnoc-strategem.m4a", "Strategem", "Cnoc", ["tense"]], ["cnoc-time-marches-on.m4a", "Time Marches On", "Cnoc", ["mystery"]], ["cnoc-town-bustle.m4a", "Town Bustle", "Cnoc", ["cheerful"]], ["cnoc-witchs-frolic.m4a", "Witchs Frolic", "Cnoc", ["playful"]], ["cnoc-yawl-moves-on.m4a", "Yawl Moves On", "Cnoc", ["calm"]], ["hagall-eccentric-witchs-shop.m4a", "Eccentric Witchs Shop", "Hagall", ["playful"]], ["hagall-further-than-the-moon.m4a", "Further Than The Moon", "Hagall", ["night"]], ["hagall-inventionear-piano.m4a", "inventionear(Piano)", "Hagall", ["calm"]], ["hagall-rusted-chain.m4a", "Rusted Chain", "Hagall", ["dark"]], ["hagall-tree-shade-waltz.m4a", "Tree Shade Waltz", "Hagall", ["calm"]], ["maou-damashii-boss02.m4a", "Boss02", "Maou Damashii", ["battle"]], ["maou-damashii-boss03.m4a", "Boss03", "Maou Damashii", ["battle"]], ["maou-damashii-boss04.m4a", "Boss04", "Maou Damashii", ["battle"]], ["maou-damashii-boss05.m4a", "Boss05", "Maou Damashii", ["battle"]], ["maou-damashii-event05.m4a", "Event05", "Maou Damashii", ["mystery"]], ["maou-damashii-event17.m4a", "Event17", "Maou Damashii", ["mystery"]], ["maou-damashii-event18.m4a", "Event18", "Maou Damashii", ["tense"]], ["maou-damashii-event31.m4a", "Event31", "Maou Damashii", ["dark"]], ["maou-damashii-event37.m4a", "Event37", "Maou Damashii", ["epic"]], ["maou-damashii-piano1.m4a", "Piano1", "Maou Damashii", ["sad"]], ["maou-damashii-theme08.m4a", "Theme08", "Maou Damashii", ["dark"]], ["maou-damashii-town12b.m4a", "Town12b", "Maou Damashii", ["calm"]], ["maou-damashii-village08.m4a", "Village08", "Maou Damashii", ["calm"]], ["mus-mus-honeymoon.m4a", "Honeymoon", "MusMus", ["tender"]], ["music-egg-all-alone.m4a", "All Alone", "Music Egg", ["sad"]], ["music-egg-breaking-heart.m4a", "Breaking Heart", "Music Egg", ["sad"]], ["music-egg-bud.m4a", "Bud", "Music Egg", ["cheerful"]], ["music-egg-candy-song.m4a", "Candy Song", "Music Egg", ["cheerful"]], ["music-egg-clock-spinning.m4a", "Clock Spinning", "Music Egg", ["mystery"]], ["music-egg-happy-days.m4a", "Happy Days", "Music Egg", ["cheerful"]], ["music-egg-himari.m4a", "Himari", "Music Egg", ["cheerful"]], ["music-egg-lamp-in-one-hand.m4a", "Lamp In One Hand", "Music Egg", ["calm"]], ["music-egg-little-joys.m4a", "Little Joys", "Music Egg", ["cheerful"]], ["music-egg-magic-crones-residence.m4a", "Magic Crones Residence", "Music Egg", ["playful"]], ["music-egg-maids-work-diary.m4a", "Maids Work Diary", "Music Egg", ["cheerful"]], ["music-egg-skirmish.m4a", "Skirmish", "Music Egg", ["battle"]], ["music-egg-suspicious-healers-workshop.m4a", "Suspicious Healers Workshop", "Music Egg", ["playful"]], ["music-egg-the-preparing-people.m4a", "The Preparing People", "Music Egg", ["epic"]], ["music-egg-under-the-same-sky.m4a", "Under The Same Sky", "Music Egg", ["tender"]], ["music-egg-waltz-of-destiny.m4a", "Waltz Of Destiny", "Music Egg", ["epic"]], ["music-egg-wondrous-time.m4a", "Wondrous Time", "Music Egg", ["cheerful"]], ["music-egg-youll-be-late.m4a", "Youll Be Late", "Music Egg", ["cheerful"]], ["muz-muz-impromptu-for-my-slumber.m4a", "Impromptu For My Slumber", "MusMus", ["tender"]], ["on-jin-bgm-loop-suspense-r02.m4a", "BGM-Loop Suspense R02", "On-Jin", ["tense"]], ["on-jin-bgm-loop-variety-r01.m4a", "BGM-Loop Variety R01", "On-Jin", ["playful"]], ["senses-circuit-jack-olantern.m4a", "Jack OLantern", "Senses Circuit", ["playful"]], ["senses-circuit-loop-86.m4a", "loop_86", "Senses Circuit", ["tense"]], ["senses-circuit-memorys-sigh.m4a", "Memorys Sigh", "Senses Circuit", ["sad"]], ["senses-circuit-sunbeam-spot-piano-ver.m4a", "Sunbeam Spot-Piano Ver-", "Senses Circuit", ["calm"]], ["senses-circuit-uneasines-s.m4a", "Uneasines S", "Senses Circuit", ["tense"]], ["senses-circuit-wish.m4a", "Wish", "Senses Circuit", ["tender"]], ["sesea.m4a", "Sea", "Sound effect", ["sea"]]];

export const FGO_TRACKS = RAW_TRACKS.map(([file, title, artist, moods]) => ({
  file,
  title,
  artist,
  moods,
  url: `${FGO_CDN_BASE}/music/${file}`,
}));

export const CHARACTER_THEMES = {
  BB: "on-jin-bgm-loop-variety-r01.m4a",
  Castoria: "senses-circuit-wish.m4a",
  Charlemagne: "music-egg-the-preparing-people.m4a",
  Ereshkigal: "amor-kana-lone-world.m4a",
  Fujimaru: "music-egg-lamp-in-one-hand.m4a",
  Gilgamesh: "cnoc-dqesque-continent.m4a",
  Hans: "hagall-inventionear-piano.m4a",
  Ishtar: "amor-kana-colorful-destination.m4a",
  "Jeanne Alter": "came-lia-dance-of-death.m4a",
  Kazuradrop: "amor-kana-ocean-of-the-heart-music-box.m4a",
  Kiara: "came-lia-gentle-nightmare.m4a",
  Meltryllis: "music-egg-waltz-of-destiny.m4a",
  Morgan: "amor-kana-fates-lamentation.m4a",
  Muramasa: "hagall-rusted-chain.m4a",
  Nero: "amor-kana-holy-concert.m4a",
  Oberon: "amor-kana-fleeting-dream-in-fog.m4a",
  "Tam Lin Tristan": "cnoc-witchs-frolic.m4a",
};

export function trackByFile(file) {
  return FGO_TRACKS.find((t) => t.file === file) ?? null;
}

export function trackUrl(file) {
  if (!file) return null;
  return `${FGO_CDN_BASE}/music/${file}`;
}

export function themeForCharacter(name) {
  if (!name) return null;
  const clean = String(name).trim().toLowerCase();
  for (const [k, file] of Object.entries(CHARACTER_THEMES)) {
    if (k.toLowerCase() === clean || clean.includes(k.toLowerCase())) {
      return trackByFile(file);
    }
  }
  return null;
}

const MOOD_CUES = [
  ["battle", /\b(battle|fight|fighting|combat|duel|clash|ambush|attack|noble phantasm|sword|blade|war)\b/i],
  ["dark", /\b(horror|dread|ominous|cursed|blood|abyss|ruin|crypt|nightmare|sinister|corruption|haunted)\b/i],
  ["tense", /\b(tense|tension|danger|urgent|alert|alarm|suspense|suspicious|warning|standoff|chase)\b/i],
  ["sad", /\b(sad|grief|sorrow|melancholy|lonely|tears|crying|loss|farewell|mourning|regret|weary)\b/i],
  ["tender", /\b(tender|warm|affection|gentle|soft|intimate|confession|embrace|comfort|quietly kind|love)\b/i],
  ["mystery", /\b(mystery|mysterious|arcane|fog|labyrinth|secret|ritual|library|moon cell|investigat|enigma)\b/i],
  ["playful", /\b(playful|teasing|mischief|chaotic|prank|scheme|bb channel|smug|joking|banter)\b/i],
  ["cheerful", /\b(cheerful|bright|festival|celebrat|happy|joyful|lively|sunny|canteen)\b/i],
  ["epic", /\b(epic|grand|throne|coronation|prophecy|destiny|heroic|majestic|glory)\b/i],
  ["sea", /\b(ocean|sea|beach|harbor|ship|coast|waves|shore)\b/i],
  ["night", /\b(night|midnight|moonlight|starlight|late at night|dusk|evening|twilight|candlelit)\b/i],
];

export function detectMusicMood(sceneText) {
  const src = String(sceneText ?? "");
  if (!src.trim()) return "calm";
  for (const [mood, re] of MOOD_CUES) {
    if (re.test(src)) return mood;
  }
  return "calm";
}

export function pickTrackForMood(seed, mood, offset = 0) {
  const list = FGO_TRACKS.filter((t) => t.moods.includes(mood));
  const pool = list.length ? list : FGO_TRACKS;
  let hash = 0;
  for (const ch of `${seed ?? "moonpaper"}:${mood}`) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return pool[(Math.abs(hash) + Math.max(0, offset)) % pool.length] ?? null;
}

// ---------- Reusable Archive Gallery Dialogs ----------

export function openBackgroundGallery({ currentUrl = "", title = "Scene archive", onSelect } = {}) {
  let cat = "Curated";
  let query = "";
  let pageSize = 36;

  const dlg = openDialog(`
    <div class="dialog-body archive-dlg">
      <div class="archive-head">
        <div>
          <h2>${esc(title)}</h2>
          <p class="hint">12 curated scenes bundled locally plus 249 FGO story locations streamed on demand.</p>
        </div>
      </div>
      <div class="archive-toolbar">
        <input type="search" id="ag-search" placeholder="Search scenes (throne, chaldea, night, forest, ruins)…" aria-label="Search scene backgrounds" autocomplete="off">
      </div>
      <div class="chips archive-cats" id="ag-cats" role="group" aria-label="Scene categories">
        ${FGO_BG_CATEGORIES.map((c) => `<button type="button" class="chip" data-ag-cat="${esc(c)}" aria-pressed="${c === cat ? "true" : "false"}">${esc(c)}</button>`).join("")}
      </div>
      <p class="hint archive-count" id="ag-count"></p>
      <div class="archive-grid" id="ag-grid"></div>
      <div class="archive-more-wrap" id="ag-more-wrap" hidden>
        <button type="button" class="btn btn-sm" id="ag-more">Show more scenes</button>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-ghost" id="ag-close">Close</button>
      </div>
    </div>`);

  const grid = $("#ag-grid", dlg);
  const countEl = $("#ag-count", dlg);
  const moreWrap = $("#ag-more-wrap", dlg);

  function filtered() {
    const q = query.trim().toLowerCase();
    return FGO_BACKGROUNDS.filter((b) => {
      if (cat === "Curated" && !b.local) return false;
      if (cat !== "All" && cat !== "Curated" && b.category !== cat) return false;
      if (!q) return true;
      return `${b.label} ${b.desc} ${b.category} ${b.key}`.toLowerCase().includes(q);
    });
  }

  function paint() {
    const items = filtered();
    const shown = items.slice(0, pageSize);
    countEl.textContent = `${items.length} ${items.length === 1 ? "scene" : "scenes"}${cat === "Curated" ? " (instant local WebP — switch to All for all 261)" : ""}`;
    if (!shown.length) {
      grid.innerHTML = `<p class="hint">No scenes match “${esc(query)}”.</p>`;
      moreWrap.hidden = true;
      return;
    }
    grid.innerHTML = shown.map((b) => `
      <button type="button" class="archive-tile ${currentUrl === b.url ? "is-selected" : ""}" data-ag-url="${esc(b.url)}" data-ag-label="${esc(b.label)}" title="${esc(b.desc)}">
        <span class="archive-thumb">
          <img src="${esc(b.url)}" alt="${esc(b.label)}" loading="lazy" decoding="async">
          ${b.local ? `<span class="archive-badge">Local</span>` : ""}
        </span>
        <span class="archive-title">${esc(b.label)}</span>
        <span class="archive-sub">${esc(b.category)}</span>
      </button>`).join("");
    moreWrap.hidden = shown.length >= items.length;
  }

  $("#ag-cats", dlg).addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ag-cat]");
    if (!btn) return;
    cat = btn.dataset.agCat;
    pageSize = 36;
    $$("[data-ag-cat]", dlg).forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.agCat === cat)));
    paint();
  });
  $("#ag-search", dlg).addEventListener("input", (e) => {
    query = e.target.value;
    if (query.trim() && cat === "Curated") {
      cat = "All";
      $$("[data-ag-cat]", dlg).forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.agCat === "All")));
    }
    pageSize = 36;
    paint();
  });
  $("#ag-more", dlg).addEventListener("click", () => { pageSize += 48; paint(); });
  grid.addEventListener("click", async (e) => {
    const tile = e.target.closest("[data-ag-url]");
    if (!tile) return;
    const url = tile.dataset.agUrl;
    const label = tile.dataset.agLabel;
    dlg.close();
    await onSelect?.({ url, label });
  });
  $("#ag-close", dlg).addEventListener("click", () => dlg.close());
  paint();
  return dlg;
}

export function openPortraitGallery({ currentUrl = "", onSelect } = {}) {
  const dlg = openDialog(`
    <div class="dialog-body archive-dlg">
      <h2>FGO Portrait Archive</h2>
      <p class="hint">Optimized local WebP portraits extracted from your FGO sprite sheets.</p>
      <div class="archive-portrait-grid" id="pg-grid">
        ${FGO_PORTRAITS.map((p) => `
          <button type="button" class="archive-portrait-tile ${currentUrl === p.url ? "is-selected" : ""}" data-pg-url="${esc(p.url)}" data-pg-name="${esc(p.name)}">
            <span class="archive-portrait-frame">
              <img src="${esc(p.url)}" alt="${esc(p.name)}" loading="lazy" decoding="async">
            </span>
            <span class="archive-title">${esc(p.name)}</span>
            <span class="archive-sub">${esc(p.subtitle)}</span>
          </button>`).join("")}
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-ghost" id="pg-close">Close</button>
      </div>
    </div>`);
  $("#pg-grid", dlg).addEventListener("click", async (e) => {
    const tile = e.target.closest("[data-pg-url]");
    if (!tile) return;
    const url = tile.dataset.pgUrl;
    const name = tile.dataset.pgName;
    dlg.close();
    await onSelect?.({ url, name });
  });
  $("#pg-close", dlg).addEventListener("click", () => dlg.close());
  return dlg;
}

export function openMusicGallery({ currentFile = "", onSelect } = {}) {
  let mood = "all";
  let query = "";
  let previewAudio = null;
  let previewFile = null;

  const stopPreview = () => {
    if (previewAudio) {
      try { previewAudio.pause(); } catch {}
      previewAudio.src = "";
      previewAudio = null;
    }
    previewFile = null;
  };

  const moodChips = [
    ["all", "All (135)"],
    ...FGO_MUSIC_MOODS.filter((m) => !["off", "auto", "theme"].includes(m.key)).map((m) => [m.key, m.label]),
  ];

  const dlg = openDialog(`
    <div class="dialog-body archive-dlg">
      <h2>Soundtrack Archive</h2>
      <p class="hint">135 mood-tagged VN tracks streamed on demand from your FGO archive.</p>
      <div class="archive-toolbar">
        <input type="search" id="mg-search" placeholder="Search by title, composer, or mood…" aria-label="Search soundtrack" autocomplete="off">
      </div>
      <div class="chips archive-cats" id="mg-moods" role="group" aria-label="Music moods">
        ${moodChips.map(([k, lbl]) => `<button type="button" class="chip" data-mg-mood="${esc(k)}" aria-pressed="${k === mood ? "true" : "false"}">${esc(lbl)}</button>`).join("")}
      </div>
      <p class="hint archive-count" id="mg-count"></p>
      <div class="archive-track-list" id="mg-list"></div>
      <div class="dialog-actions">
        <button type="button" class="btn btn-ghost" id="mg-close">Close</button>
      </div>
    </div>`, { onClose: stopPreview });

  const listEl = $("#mg-list", dlg);
  const countEl = $("#mg-count", dlg);

  function paint() {
    const q = query.trim().toLowerCase();
    const items = FGO_TRACKS.filter((t) => {
      if (mood !== "all" && !t.moods.includes(mood)) return false;
      if (!q) return true;
      return `${t.title} ${t.artist} ${t.moods.join(" ")}`.toLowerCase().includes(q);
    });
    countEl.textContent = `${items.length} ${items.length === 1 ? "track" : "tracks"}`;
    if (!items.length) {
      listEl.innerHTML = `<p class="hint">No tracks match “${esc(query)}”.</p>`;
      return;
    }
    listEl.innerHTML = items.map((t) => `
      <div class="archive-track-row ${currentFile === t.file ? "is-selected" : ""}">
        <button type="button" class="btn btn-sm archive-play" data-mg-play="${esc(t.file)}" aria-label="${previewFile === t.file ? "Stop preview" : `Preview ${t.title}`}">
          ${previewFile === t.file ? "Stop" : "Play"}
        </button>
        <div class="archive-track-meta">
          <strong>${esc(t.title)}</strong>
          <small>${esc(t.artist)} · ${esc(t.moods.join(", "))}</small>
        </div>
        <button type="button" class="btn btn-sm ${currentFile === t.file ? "btn-primary" : ""}" data-mg-pick="${esc(t.file)}">
          ${currentFile === t.file ? "Active" : "Use"}
        </button>
      </div>`).join("");
  }

  $("#mg-moods", dlg).addEventListener("click", (e) => {
    const btn = e.target.closest("[data-mg-mood]");
    if (!btn) return;
    mood = btn.dataset.mgMood;
    $$("[data-mg-mood]", dlg).forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.mgMood === mood)));
    paint();
  });
  $("#mg-search", dlg).addEventListener("input", (e) => { query = e.target.value; paint(); });
  listEl.addEventListener("click", async (e) => {
    const playBtn = e.target.closest("[data-mg-play]");
    if (playBtn) {
      const file = playBtn.dataset.mgPlay;
      if (previewFile === file) {
        stopPreview();
        paint();
        return;
      }
      stopPreview();
      const t = trackByFile(file);
      if (!t) return;
      previewFile = file;
      previewAudio = new Audio(t.url);
      previewAudio.volume = 0.4;
      previewAudio.loop = true;
      previewAudio.play().catch(() => {});
      paint();
      return;
    }
    const pickBtn = e.target.closest("[data-mg-pick]");
    if (pickBtn) {
      const t = trackByFile(pickBtn.dataset.mgPick);
      stopPreview();
      dlg.close();
      if (t) await onSelect?.(t);
    }
  });
  $("#mg-close", dlg).addEventListener("click", () => dlg.close());
  paint();
  return dlg;
}
