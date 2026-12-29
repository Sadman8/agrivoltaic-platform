# Agrivoltaic platform

Agrivoltaics means growing crops and making solar power on the same field: the panels stand on tall posts and the crops grow underneath.

This web app shows such a field as a flat 2D map and as a detailed 3D scene. You can move the sun through any day of the year and watch the shadows, the solar power, the light on the crops and the soil readings change together. You can also play through a whole season and watch the crops grow from seedlings to harvest, and see which ones get too little light under the panels.

You can also plan with it: change every row of panels, let the app look for a good layout, work out the money, compare designs, walk through the field and print a report.

It starts with two made-up sample fields, one in Spain and one in Tetulia, Bangladesh. You can add fields of your own, even drawn on a real map. What the shade does to each crop comes from published field trials, listed on the Research page. All readings are calculated by the app, not measured by real sensors.

## What is new

- **Seven crops from Bangladesh:** rice, ginger, turmeric, onion, garlic, tomato and eggplant, each with its own 3D plants. Rice grows in a wet paddy.
- **Shade by kind of crop:** each kind of crop now reacts to shade in its own way. At 40% shade lettuce keeps about 85% of its harvest, rice 70% and onions 67%. Ginger and turmeric can even gain a little.
- **Land score:** one number for how well a field uses its land. The Tetulia sample field scores 1.40.
- **Tetulia sample field**, next to the one in Spain. The app warns that its onions and garlic get too much shade.
- **Research page:** each study, its link, and how far the app is from it.
- **Money in taka (BDT)** and a new look.

## Run it on your computer

1. Install [Node.js](https://nodejs.org) (this project was built and tested with version 26).
2. Open a terminal in this folder and run:

   ```
   npm install
   npm run dev
   ```

3. Open the address it prints, normally http://localhost:5173.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app for development; changes show up at once |
| `npm run build` | Checks the code and makes the finished website in `dist/` |
| `npm run preview` | Opens the finished website to check it |

If `npm run build` crashes on Windows with "lib.d.ts does not exist", the folder path is too long. Move the project somewhere shorter, such as `C:\projects\agrivoltaic-platform`.

## How to use it

- **The field name** (top left) is a menu. It switches between fields and adds new ones.
- **2D, 3D** (top right) switches the view.
- **The time control** (bottom) has two settings:
  - *Day* moves through the hours. The white line is the real path of the sun for the chosen date. Drag the sun, or press play to run through the day.
  - *Season* moves through the year. Each crop has its own line: it starts thin on planting day, swells as the plants grow and turns gold while the crop is harvested. Drag along it, or press play to watch the field grow. A crop name in red needs attention; click it to see why.
- **The date box** shows how the same field behaves in summer and winter.
- **Click a panel row, a crop or a sensor** to see its readings, then "Zoom in here" to go to it. Press Esc to close. For a crop you see how far it has grown, when it will be ready, whether it gets enough light and warmth, and what to change if it does not. You can also try another planting day there.
- **Layers** (top left) shows or hides each part.
  - *Daily light map* paints how much of the day's sunlight reaches each square metre of ground.
  - *Colour crops by* can show soil moisture or plant health in place of the crop type.
  - *Street map* puts OpenStreetMap behind the 2D view.
  - *Real past weather* replaces the made-up clouds and temperatures. See below.
- **In 3D**, drag to turn, scroll to zoom, right-drag to move. Go right down to the plants: the closer you are, the more detail there is.
- **Walk in the field** (bottom left, 3D only) puts you between the rows at eye level. Walk with W A S D or the up and down arrows, turn with left and right, drag to look around and hold Shift to run. On a phone, push the round pad. Press Esc to stop.

In the Vega demo field in Spain there are things to find: panel row S-08 is making too little power, the spinach was planted too late and gets too hot, its soil probe is offline, and the open-field lettuce dries out faster than the shaded lettuce. The Tetulia sample field grows the six crops of a [trial in northern Bangladesh](https://doi.org/10.1002/pei3.70154): tomato, eggplant, onion, garlic, ginger and turmeric. Its layout is our own, not the layout of that trial.

Your changes to the sample fields are kept too. Use Undo to take them back, or "Put the first rows of this field back" under Best layout.

## Change the solar panels

Click a panel row, in 3D or on the map. Then you can

- set its **height**, from 2.5 to 5 m;
- set its **length**, from about 9 to 49 m;
- let it **follow the sun**, or fix its tilt anywhere up to 55° to the east or west;
- **move** it with the arrow buttons, half a metre at a time, or drag it with the mouse or a finger;
- **add** a row like it, or **remove** it;
- give all rows the same height and tilt.

Power, shade, light and growth are worked out again at once. A row cannot stand outside the fence, on the track, or less than 5.2 m from the next row; the app says so when you try.

**Undo and redo** are at the top, or press Ctrl+Z and Ctrl+Y. They cover rows and planting days. The steps are forgotten when you open another field or reload the page, but the design itself is saved.

## Planning tools

The buttons at the right (above the field on a phone) open these. Best layout, Compare and Report also show the land score, explained below.

- **Best layout** tries up to 84 layouts, with rows 5.5 to 12 m apart and 2.5 to 5 m high, and suggests one. Say whether power or harvest matters more, how high your machines need the panels, and whether every crop must get enough light. If no layout suits every crop, it looks at the ones that suit the most. Each dot in the chart is one layout; click a dot to choose it. A taller layout is only suggested when the harvest gains from it, because tall posts cost more.
- **Money** adds up a year: power sold, harvest sold, costs, and how long the panels take to pay for themselves. It starts with example prices in Bangladeshi taka (BDT), written in lakh and crore. The power price follows the 2026 contracts for large solar plants in Bangladesh; the building costs and most crop prices are rough guesses, so type your own. You can also change the currency; that changes only the name, not the numbers.
- **Compare** saves designs of a field under a name and shows two of them next to each other.
- **Report** makes a page with the plan, the main numbers, warnings, power for each month, crops and rows. Press "Print or save as PDF". The money part is only there after you have typed your own prices.
- **Research** shows how each kind of crop reacts to shade, which studies that comes from, how far the app is from other studies, and what it leaves out.

### The land score

The land score (researchers call it the land equivalent ratio) says how well a field uses its land. It adds two shares:

- the harvest, compared with the same beds without panels;
- the power, compared with the same land filled with rows 5.5 m apart and 2.5 m high.

A score of 1.40 means that one hectare gives as much as 1.40 hectares split between a farm and a solar park. A score below 1 means that splitting the land would be better. A high score can still hide a crop that does badly, so read the warnings too.

## Real past weather

Tick **Real past weather** under Layers. The app then asks [Open-Meteo.com](https://open-meteo.com/) for the sunshine and temperatures of the last five full years at that field and uses the average for each day of the year. It sends only the field's place, rounded to about 1 km. The answer is kept in your browser, so it is asked for once.

The free Open-Meteo service is for non-commercial use only. Its data has the [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) licence, so keep the "Weather data by Open-Meteo.com" link where the data is shown. For business use you need one of their paid plans.

## Add another field

Click the field name at the top left, then **Add a field**. Fill in:

| Question | What you can enter |
| --- | --- |
| Field name | Anything up to 60 characters |
| Where it is | Latitude from -65 to 65 and any longitude, or press "Use where I am now" |
| Time zone | Any time zone; yours is filled in already. The form warns you if it does not fit the place |
| Its shape | A tidy rectangle, or your own shape drawn on the map |
| Solar panels | Rows 6.5 to 12 m apart and 2.5 to 5 m high; for a rectangle also 3 to 16 rows on each side of the track |
| Crops | 1 to 6, from lettuce, strawberries, broccoli, potatoes, spinach, climbing beans, rice, tomatoes, eggplant, onions, garlic, ginger and turmeric |
| When to plant them | "Best day" lets the app choose; or pick the 1st or 15th of any month |

**To draw the shape**, choose "Draw it on the map", find your field and click its corners one after the other. Drag a corner to move it. The app fits the rows and beds inside. Rows always run from north to south, and a track crosses the middle from west to east. A drawn field can have 3 to 40 corners and be 0.25 to 2.5 hectares, at most 240 m wide and 200 m from north to south. For a bigger farm, draw one part of it.

Under each crop the form says when it will be ready and whether it gets enough light and warmth at that place. If not, it suggests another planting day or how far apart the rows should be.

The small plan at the top of the form is redrawn as you type. The app then builds the whole field in 2D and 3D. Sunrise, sunset, shade, power and growth are worked out for that place. The sensor readings are simulated.

To change or delete a field, open the menu and press **Edit** next to its name. The sample fields cannot be changed there. If you change the shape, the spacing or the height in the form, the rows start again in even lines; the form tells you before you save.

## What is saved, and what goes over the internet

Fields, designs, prices and the past weather are saved in your browser on this computer only. Clearing the browser's data deletes them. The app has no server of its own. It uses the internet for only two things, and only when you switch them on:

- **Map pictures** from OpenStreetMap, for the street map and for drawing a field. Their server can see which area you look at.
- **Real past weather** from Open-Meteo, as described above.

## How the whole thing works

One moment in time drives everything. When you move the sun, this happens:

```mermaid
flowchart TD
    A[You drag the sun or change the date] --> B[Store: date and time]
    B --> C[Sun position]
    C --> D[Panel tilt]
    C --> E[Sunlight strength]
    D --> F[Shade on the ground]
    E --> F
    D --> G[Solar power]
    E --> G
    F --> H[Light on the crops]
    B --> I[Soil moisture and weather]
    F --> N[Growth, day by day since planting]
    I --> N
    N --> J
    G --> J[Readings]
    H --> J
    I --> J
    C --> K[3D field: sun, sky, shadows]
    D --> K
    N --> K
    J --> K
    J --> L[2D map]
    J --> M[Dashboard and details panel]
```

1. **The store** (`src/store/usePlatformStore.ts`) holds the shared facts: the open field and its design, the steps for undo, time, view, visible layers, what is selected and the latest readings. Every part of the screen reads from it, so they always agree. Click a row in 3D and it is selected on the map too.
2. **The sun** (`src/geo/sunPosition.ts`) uses the SunCalc library to work out where the sun is for the field's location, date and time.
3. **The panels** turn on a north-south axis to face the sun, up to 55°. When the sun is low they flatten out so that rows do not shade each other. This is called backtracking. Each row does this for its own distance to the next one, and a row with a fixed tilt stays as it is.
4. **The shade** (`src/geo/shadeModel.ts`) follows a line from the ground towards the sun and checks whether a panel is in the way. The daily light map does this for every square metre, every 20 minutes of the day, and adds it all up.
5. **The growth** (`src/data/growthModel.ts`) starts each crop on its planting day and goes forward one day at a time. The next part explains it.
6. **The readings** (`src/data/telemetrySocket.ts`) turn that into power, light on crops, moisture and temperature. The file behaves like a live data feed: it sends new readings every two seconds and whenever the time changes.
7. **The two views** draw the result. Both use the same field data and the same colours (`src/maps/layerSync.ts`).

### How the crops grow

Every crop is planted on the same day each year. From then on, for each day:

1. **Light.** The app follows the sun through the day and adds up the light that reaches the beds of that crop, past the rows near it.
2. **Warmth** makes the crop older. In cool weather it waits; at its favourite temperature it moves on at full speed. The shade slows it a little.
3. **Light makes it bigger.** The first light of the day counts most. A crop grows at 80% of full speed at the bottom of the light range it likes, and more light adds less and less.
4. **Shade takes harvest away, or adds some.** The app compares the light under the panels with the light in the open. How much that changes the harvest depends on the kind of crop; see the next part.
5. **Heat takes harvest away.** Above a certain temperature the plants suffer. Under the panels it is about 1 °C cooler, so in hot months lettuce and spinach can do better there than in the open field.

The result is the age and size of the plants. In 3D each plant goes through three models, a seedling, a half-grown plant and a full-grown one, and changes size a little every day. Some plants run ahead of others, as in a real field. Flowers, fruit and heads appear only when the crop is old enough, and potato leaves turn yellow before harvest. After harvest the beds are bare until the next planting day.

The app warns you when, over the whole season, a crop

- gets less light than it needs, or loses more than a quarter of its harvest to shade,
- loses more than a quarter of its harvest to heat,
- meets nights cold enough to kill it, or
- never gets ripe.

To find the best planting day it grows the crop from 24 different days of the year and compares the harvests. If two days are nearly as good, it takes the one with the shorter season.

### Where the shade numbers come from

Each kind of crop has its own curve in `src/data/shadeResponse.ts`. This is the harvest next to full sun:

| Kind of crop | 20% shade | 40% shade | 60% shade | Behind it |
| --- | --- | --- | --- | --- |
| Lettuce, broccoli, spinach | 91% | 85% | 82% | 44 results, 6 studies |
| Potatoes, onions, garlic | 91% | 67% | 29% | 21 results, 6 studies |
| Rice | 91% | 70% | 43% | 35 results, 12 studies of rice, wheat and barley |
| Climbing beans | 76% | 55% | 37% | 77 results, 18 studies of beans and other pulses |
| Tomatoes, eggplant | 89% | 78% | 68% | 8 results, 1 study, tomato only |
| Strawberries | 97% | 94% | 78% | 5 results, 1 study, one shade level |
| Ginger, turmeric | 109% | 109% | 100% | 4 results, 2 studies; drawn by hand |

All but the last were fitted for this project to the results collected by Jha, Heiser, Kelvey and Huang in [Crop Yield Responses to Reduced Solar Radiation in Agrivoltaic Systems](https://doi.org/10.3390/agronomy16100985) (Agronomy, 2026). Their data file is not part of this project. The ginger and turmeric curve goes through trials in [Tetulia](https://doi.org/10.1002/pei3.70154) and [Florida](https://doi.org/10.3390/agronomy12081910).

### How far to trust the numbers

Results differ a lot from farm to farm, so the curves are averages. This is how they compare with studies that were not used to make them:

| Crop | Shade | Study | Study says | App says |
| --- | --- | --- | --- | --- |
| Rice | 27% of the ground covered | Chikusei, Japan | 76% | 85% |
| Soybean, dry west | 33% of the ground covered | US Midwest, computer model | 106% | 62% |
| Soybean, wet east | 33% of the ground covered | US Midwest, computer model | 84% | 62% |
| Tomato | 30%, our guess | Tetulia | 86% | 84% |
| Eggplant | 30%, our guess | Tetulia | 85% | 84% |
| Garlic | 30%, our guess | Tetulia | 81% | 81% |
| Onion | 30%, our guess | Tetulia | 80% | 81% |

- **Beans:** the app is probably too gloomy. The soybean numbers it is compared with come from a computer model, not from a field.
- **Rice:** the app is 9 points too high next to the trial in Japan. We read about that trial in the news, not in the paper itself.
- **Tetulia:** the study does not say how much shade there was, so 30% is our guess and this is only a rough check. It had two small plots, and part of its numbers came from farmers' own answers.
- **Tomatoes, eggplant, strawberries, ginger and turmeric** rest on only one or two studies each.
- **Prices:** those for garlic and turmeric are rough guesses. Type your own.
- **Rice in Manikganj:** a trial by BRAC University reports good results with rice that stands shade. Its numbers are not published yet, so nothing here uses them.

### Studies

| Study | Used for | How we read it |
| --- | --- | --- |
| Jha, Heiser, Kelvey and Huang, [Crop Yield Responses to Reduced Solar Radiation in Agrivoltaic Systems](https://doi.org/10.3390/agronomy16100985), 2026 | The shade curves | In part, and its data file |
| Chowdhury, Jahan, Saikat, Irfanullah and Selim, [Exploring Agrivoltaics in Northern Bangladesh](https://doi.org/10.1002/pei3.70154), 2026 | Ginger and turmeric curve, crops of the Tetulia field, a check | In full |
| Retana-Cordero, Flores, Freyre and Gómez, [Ginger and Turmeric Production in Florida](https://doi.org/10.3390/agronomy12081910), 2022 | Ginger and turmeric curve | In part |
| University of Tokyo team, [six years of rice below solar panels](https://www.pv-magazine.com/2025/04/01/six-year-test-field-shows-agrivoltaics-can-be-critical-for-rice-productivity/), 2025 | A check on rice | In the news only |
| Jia, Peng, Guan and others, [Impacts of agrivoltaics in the US Midwest](https://pmc.ncbi.nlm.nih.gov/articles/PMC12974514/), 2026 | A check on beans | In part |
| Wicharuck, Syahputra, Khongdee and others, [Lettuce under agrivoltaic systems in Northern Thailand](https://doi.org/10.1038/s41598-025-23083-y), 2025 | A land score of 1.12 to compare with | In part |

What to expect with rows 8.5 m apart and the app's own weather: the panels keep away about half of the light. Lettuce, spinach, broccoli and strawberries then still give 83 to 89% of the open-field harvest, and ginger and turmeric in Bangladesh about as much as in the open. In southern Spain it is too cold for ginger and turmeric to ripen. Potatoes, beans, rice, onions and garlic lose about half, and tomatoes and eggplant almost a third, so the app warns about them. Rows further apart let in more light, but fewer panels fit on the same land.

### Where things are placed

A field is stored in metres from a centre point: `x` is east, `y` is up and `z` is south. `src/geo/projection.ts` converts between metres and longitude/latitude, which is how the 3D field and the map line up.

### How the 3D scene is made

The plants, panels, posts, sensors, tractor, buildings and trees are 3D models. Each crop was modelled at three ages. The seven crops from Bangladesh have a file each, which is loaded only when a field grows that crop. They were made in [Blender](https://www.blender.org) by the scripts in `tools/blender/`, which also paint the pictures of soil, gravel, grass, bark, leaves and solar cells. The results are in `public/models/` and `public/textures/`.

`src/three/builders/` places those models in the field. For example, a panel row 40 m long is 34 copies of one piece: two framed modules with their clamps, cables and a length of the turning tube.

You need Blender only to change the models. This was made with version 5.3. To rebuild a group, run this in the project folder:

```
blender --background --factory-startup --python tools/blender/build.py -- plants public
```

The groups are `plants` (the first six crops), `crops` (the other seven), `hardware`, `yard` and `textures`. If your computer does not know the command `blender`, use the full path to the program.

### How the 3D scene stays fast

- Most models exist in two to four versions. Close up you get every leaf vein and bolt; far away a much simpler shape takes over (`src/three/LodField.ts`).
- Thousands of panels and plants are drawn as copies of a few models, so the graphics card gets few instructions. Whatever is outside the picture is skipped.
- A new picture is drawn only when something changes.
- If drawing gets slow, the app lowers the resolution and the detail by itself.
- The map library is downloaded only when you first open the map.

### How the main numbers are calculated

| Reading | Method |
| --- | --- |
| Sunlight | Haurwitz clear-sky formula, reduced by a made-up cloud level for each date, or by the real average with past weather |
| Solar power | Sunlight on the tilted panel × rated power, less 0.35% per °C above 25 °C and 10% system losses |
| Power in a year | The same sum for every fifth day, half-hour by half-hour, with every row in good repair |
| Harvest, next to no panels | Harvest below the panels ÷ harvest of the same beds without panels |
| Land score | Harvest share + yearly power ÷ power of the same land filled with rows 5.5 m apart |
| Light on crops (PAR) | Direct light that is not shaded, plus the scattered light from the part of the sky that the panels leave open |
| Soil moisture | Rises with watering at 06:00, then dries out; open ground dries about twice as fast |
| Air temperature | A yearly and daily wave that depends on the distance from the equator, plus a little for sunny and cloudy days; or the real average with past weather |
| Growth and harvest | Light, warmth and the shade curves added up day by day, as described above |
| Plant health (NDVI) | 0.15 for bare soil, rising to a sample value for each crop as the leaves cover the bed |

These are simple models for showing how the system behaves. Do not use them to design a real solar plant, to decide on an investment or to decide when to water real crops. The money part leaves out taxes, loans, repairs and price changes. The facts about each crop in `src/data/crops.ts`, such as the light it likes and the days to harvest, are typical values, not values for one variety. The growth part leaves out the water that shade saves, which can help a crop in dry places. It also leaves out rain, soil, fertiliser, pests, height above the sea and, unless you tick the box, real weather. Ask a local farm adviser before you plant.

## What is in each folder

```
src/
├── data/
│   ├── siteApi.ts            The two sample fields, and where a field's layout comes from
│   ├── fieldBuilder.ts       Lays out a new field from the form or a drawn shape
│   ├── limits.ts             The smallest and biggest values the form accepts
│   ├── panels.ts             Panel sizes, and where a row may stand
│   ├── rowEdits.ts           Moves, copies, changes and removes one row
│   ├── design.ts             Puts changed rows and planting days into a field
│   ├── crops.ts              Facts about each crop: light, warmth, days to harvest
│   ├── shadeResponse.ts      What shade does to each kind of crop, from field trials
│   ├── research.ts           The studies, and the numbers the app is checked against
│   ├── growthModel.ts        Grows the crops day by day; finds the best planting day
│   ├── growthAdvice.ts       Warnings, and what to change
│   ├── cropLight.ts          Light on each crop, day by day
│   ├── solarYield.ts         Power of each row in a year
│   ├── results.ts            Yearly power, harvest, land score and money of a design
│   ├── layoutFinder.ts       Tries many layouts and picks the best
│   ├── realWeather.ts        Gets past weather from Open-Meteo
│   ├── savedFields.ts        Saves fields, designs and prices in the browser
│   ├── telemetrySocket.ts    Works out the readings and sends them like a live feed
│   └── weather.ts            Sunlight, clouds, temperature, humidity
├── store/
│   └── usePlatformStore.ts   Shared state for the whole app
├── geo/
│   ├── projection.ts         Longitude/latitude to metres and back
│   ├── shapes.ts             Sums with outlines: area, inside or outside
│   ├── sunPosition.ts        Sun position and the field's local time
│   └── shadeModel.ts         Panel tilt, shade and the daily light map
├── maps/
│   ├── Map2DView.tsx         The 2D map
│   ├── DualModeContainer.tsx Switches between 2D and 3D
│   ├── layerSync.ts          Colours and camera position shared by both views
│   └── groundPainter.ts      Paints the surrounding countryside
├── three/
│   ├── Scene3DView.tsx       Connects React to the 3D scene
│   ├── SceneManager.ts       Runs the 3D scene
│   ├── CameraRig.ts          Camera movement and smooth flights
│   ├── Walker.ts             Walking at eye level
│   ├── LightingRig.ts        Sun, sky, clouds and shadows
│   ├── assets.ts             Loads the models and pictures
│   ├── materials.ts          How soil, leaves, glass and metal react to light
│   ├── LodField.ts           Swaps models by distance and by age of the plants
│   ├── RaycastController.ts  Finds what is under the mouse
│   ├── PerformanceMonitor.ts Lowers resolution and detail if drawing is slow
│   └── builders/             Land and trees, farmyard, solar panels, crops, sensors
├── components/               Field menu and form, map drawing, dashboard, ribbons, layers, row editor, planning tools, report, research page
└── types/platform.ts         The shape of all the data
public/
├── models/                   3D models made in Blender
└── textures/                 Pictures for soil, leaves, solar cells and more
tools/blender/                The scripts that make both
```

## Use the exact layout of a real farm

Draw the field on the map, then move and change its rows one by one until they match. That is enough for most fields.

If the crop areas, sensors or farmyard must match too, edit the Vega demo field in `src/data/siteApi.ts` instead. It holds the location, time zone, outline, every crop area and sensor, the first rows and the farmyard. The map, the 3D scene and the calculations all follow from it.

Two limits to know about: panel rows always run from north to south, and the trees and neighbouring fields are scenery, drawn in `src/three/builders/TerrainBuilder.ts` and `src/maps/groundPainter.ts`.

To show real sensor data, replace the inside of `TelemetrySocket` in `src/data/telemetrySocket.ts` with a connection to your own server. It has to send the `TelemetryFrame` shape from `src/types/platform.ts`.

## Built from the project specification

The app follows the "Agrivoltaic Platform: Three.js Frontend Architecture" document, version 1.1. In the PDF, the text is scrambled from section 2.3 on page 3 to the end. These parts could not be read in full and were designed for this project instead:

- the rest of the shared state layout
- the details of the 2D/3D map specification
- the scene setup code and its exact values (sizes, colours, light strengths)

The technology list, folder structure and the job of each file come from the readable part.

Two things differ from the document on purpose. It describes a split view with the map and the 3D field side by side; that was removed. It describes one site; the menu for adding more fields is new, and so are the row editor, the planning tools, the Research page, real past weather and walking.

## Built with

React, TypeScript, Vite, Tailwind CSS, Three.js, MapLibre GL JS, Zustand, SunCalc and Blender. The typefaces are IBM Plex Sans and IBM Plex Mono, and the icons are from Lucide. The look follows our Aeolus AI project. Street map data © OpenStreetMap contributors. Past weather data by [Open-Meteo.com](https://open-meteo.com/).
