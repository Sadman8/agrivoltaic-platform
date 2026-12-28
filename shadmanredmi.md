# Agrivoltaic platform

Agrivoltaics means growing crops and making solar power on the same field: the panels stand on tall posts and the crops grow underneath.

This web app shows such a field as a flat 2D map and as a detailed 3D scene. You can move the sun through any day of the year and watch the shadows, the solar power, the light on the crops and the soil readings change together.

It starts with a made-up demo field, and you can add fields of your own. All readings are calculated by the app, not measured by real sensors.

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
- **2D map, 3D field** (top right) switches the view.
- **The day ribbon** (bottom) is the time control. The white line is the real path of the sun for the chosen date. Drag the sun, or press play to run through the day.
- **The date box** shows how the same field behaves in summer and winter.
- **Click a panel row, a crop or a sensor** to see its readings, then "Zoom in here" to go to it. Press Esc to close.
- **Layers** (top left) shows or hides each part.
  - *Daily light map* paints how much of the day's sunlight reaches each square metre of ground.
  - *Colour crops by* can show soil moisture or plant health in place of the crop type.
  - *Street map* puts OpenStreetMap behind the 2D view. It is the only part that needs the internet.
- **In 3D**, drag to turn, scroll to zoom, right-drag to move. Go right down to the plants: the closer you are, the more detail there is.

In the demo field there are things to find: panel row S-08 is making too little power, the spinach soil probe is offline, and the open-field lettuce dries out faster than the shaded lettuce.

## Add another field

Click the field name at the top left, then **Add a field**. Fill in:

| Question | What you can enter |
| --- | --- |
| Field name | Anything up to 60 characters |
| Where it is | Latitude from -65 to 65 and any longitude, or press "Use where I am now" |
| Time zone | Any time zone; yours is filled in already |
| Solar panels | 3 to 16 rows on each side of the track, 6.5 to 12 m apart, 2.5 to 5 m high |
| Crops | 1 to 6, from lettuce, strawberries, broccoli, potatoes, spinach and climbing beans |

The small plan at the top of the form is redrawn as you type. The app then builds the whole field in 2D and 3D. Sunrise, sunset, shade and power are worked out for that place. The sensor readings are simulated.

To change or delete a field, open the menu and press **Edit** next to its name. The demo field cannot be changed there.

Your fields are saved in your browser on this computer only. They are not sent anywhere, and clearing the browser's data deletes them.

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
    G --> J[Readings]
    H --> J
    I --> J
    C --> K[3D field: sun, sky, shadows]
    D --> K
    J --> K
    J --> L[2D map]
    J --> M[Dashboard and details panel]
```

1. **The store** (`src/store/usePlatformStore.ts`) holds the shared facts: the open field, time, view, visible layers, what is selected and the latest readings. Every part of the screen reads from it, so they always agree. Click a row in 3D and it is selected on the map too.
2. **The sun** (`src/geo/sunPosition.ts`) uses the SunCalc library to work out where the sun is for the field's location, date and time.
3. **The panels** turn on a north-south axis to face the sun, up to 55°. When the sun is low they flatten out so that rows do not shade each other. This is called backtracking.
4. **The shade** (`src/geo/shadeModel.ts`) follows a line from the ground towards the sun and checks whether a panel is in the way. The daily light map does this for every square metre, every 20 minutes of the day, and adds it all up.
5. **The readings** (`src/data/telemetrySocket.ts`) turn that into power, light on crops, moisture and temperature. The file behaves like a live data feed: it sends new readings every two seconds and whenever the time changes.
6. **The two views** draw the result. Both use the same field data and the same colours (`src/maps/layerSync.ts`).

### Where things are placed

A field is stored in metres from a centre point: `x` is east, `y` is up and `z` is south. `src/geo/projection.ts` converts between metres and longitude/latitude, which is how the 3D field and the map line up.

### How the 3D scene is made

The plants, panels, posts, sensors, tractor, buildings and trees are 3D models. They were made in [Blender](https://www.blender.org) by the scripts in `tools/blender/`, which also paint the pictures of soil, gravel, grass, bark, leaves and solar cells. The results are in `public/models/` and `public/textures/`.

`src/three/builders/` places those models in the field. For example, a panel row is 34 copies of one piece: two framed modules with their clamps, cables and a length of the turning tube.

You need Blender only to change the models. This was made with version 5.3. To rebuild a group, run this in the project folder:

```
blender --background --factory-startup --python tools/blender/build.py -- plants public
```

The groups are `plants`, `hardware`, `yard` and `textures`. If your computer does not know the command `blender`, use the full path to the program.

### How the 3D scene stays fast

- Most models exist in two to four versions. Close up you get every leaf vein and bolt; far away a much simpler shape takes over (`src/three/LodField.ts`).
- Thousands of panels and plants are drawn as copies of a few models, so the graphics card gets few instructions. Whatever is outside the picture is skipped.
- A new picture is drawn only when something changes.
- If drawing gets slow, the app lowers the resolution and the detail by itself.
- The map library is downloaded only when you first open the map.

### How the main numbers are calculated

| Reading | Method |
| --- | --- |
| Sunlight | Haurwitz clear-sky formula, reduced by a made-up cloud level for each date |
| Solar power | Sunlight on the tilted panel × rated power, less 0.35% per °C above 25 °C and 10% system losses |
| Light on crops (PAR) | Direct light that is not shaded, plus 68% of the scattered sky light |
| Soil moisture | Rises with watering at 06:00, then dries out; open ground dries about twice as fast |
| Plant health (NDVI) | A fixed sample value for each crop |

These are simple models for showing how the system behaves. Do not use them to design a real solar plant or to decide when to water real crops. The "does best between" ranges for each crop are sample values too.

## What is in each folder

```
src/
├── data/
│   ├── siteApi.ts            The demo field, and where a field's layout comes from
│   ├── fieldBuilder.ts       Lays out a new field from the form; facts about each crop
│   ├── savedFields.ts        Saves your fields in the browser
│   ├── telemetrySocket.ts    Works out the readings and sends them like a live feed
│   └── weather.ts            Sunlight, clouds, temperature, humidity
├── store/
│   └── usePlatformStore.ts   Shared state for the whole app
├── geo/
│   ├── projection.ts         Longitude/latitude to metres and back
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
│   ├── LightingRig.ts        Sun, sky, clouds and shadows
│   ├── assets.ts             Loads the models and pictures
│   ├── materials.ts          How soil, leaves, glass and metal react to light
│   ├── LodField.ts           Swaps between detailed and simple models by distance
│   ├── RaycastController.ts  Finds what is under the mouse
│   ├── PerformanceMonitor.ts Lowers resolution and detail if drawing is slow
│   └── builders/             Land and trees, farmyard, solar panels, crops, sensors
├── components/               Field menu and form, dashboard, day ribbon, layers, details
└── types/platform.ts         The shape of all the data
public/
├── models/                   3D models made in Blender
└── textures/                 Pictures for soil, leaves, solar cells and more
tools/blender/                The scripts that make both
```

## Use the exact layout of a real farm

The form makes a tidy standard layout. For a real farm, edit the demo in `src/data/siteApi.ts` instead. It holds the location, time zone, every panel row, crop area and sensor, and the farmyard. The map, the 3D scene and the calculations all follow from it.

Two limits to know about: panel rows must be evenly spaced and 40 m long, and the trees and neighbouring fields are scenery, drawn in `src/three/builders/TerrainBuilder.ts` and `src/maps/groundPainter.ts`.

To show real sensor data, replace the inside of `TelemetrySocket` in `src/data/telemetrySocket.ts` with a connection to your own server. It has to send the `TelemetryFrame` shape from `src/types/platform.ts`.

## Built from the project specification

The app follows the "Agrivoltaic Platform: Three.js Frontend Architecture" document, version 1.1. In the PDF, the text is scrambled from section 2.3 on page 3 to the end. These parts could not be read in full and were designed for this project instead:

- the rest of the shared state layout
- the details of the 2D/3D map specification
- the scene setup code and its exact values (sizes, colours, light strengths)

The technology list, folder structure and the job of each file come from the readable part.

Two things differ from the document on purpose. It describes a split view with the map and the 3D field side by side; that was removed. It describes one site; the menu for adding more fields is new.

## Built with

React, TypeScript, Vite, Tailwind CSS, Three.js, MapLibre GL JS, Zustand, SunCalc and Blender. The typeface is Barlow. Street map data © OpenStreetMap contributors.
