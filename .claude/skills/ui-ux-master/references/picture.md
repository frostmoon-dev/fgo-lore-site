# Drawing the subject

A weak picture is worse than none. Look at it alone at full size. If you wouldn't hang it up, draw it differently or use type, data or color instead.

## Choose how to make it

- **Rendered.** For anything a visitor would pick up, buy, eat or wear. With Blender on the machine (`blender --version`, or `/Applications/Blender.app/Contents/MacOS/Blender`) the [studio](../scripts/studio.py) turns a dozen lines into a lit product picture with a soft shadow and a transparent background. Read its first lines for the shapes and materials.
- **Drawn.** For tools, machines, plants, maps, sections and plans, flat, exact and from one side. SVG with true proportions and few, deliberate line weights. Best when parts must change color or light up.
- **Live.** One object in a canvas with a small shader, only when the visitor turns it, moves the light or changes the material. It costs the most time and looks like a toy when it is rushed.
- Never people with faces made of ellipses, blobs, emoji as icons, mascots, or gradients that pretend to be a photo.

## The studio

```python
import sys; sys.path.insert(0, "SKILL/scripts")
from studio import *
bottle = lathe([(0, 0), (0, 0), (2.9, 0), (3.2, .4), (3.2, 10.5), (1.3, 14), (1.25, 18)], glass())
sauce = lathe([(0, .3), (0, .3), (2.95, .5), (2.95, 10.4), (1.05, 14), (1.05, 16)], liquid("#c22a10", bits="#f2c46b"))
label = wrap("label.png", radius=3.23, bottom=2.2, height=6.4)
place(group(bottle, sauce, label), turn=-12)
shoot("bottle.webp", 1200, 1200, page=PAGE)   # PAGE is the color this page has behind the picture
```

That gives a thing to lay over the page, for choices, details and lists. The first screen of a page that sells something deserves more, a whole place at the moment when people want the thing. `land()` makes the ground, `boards()` a wooden table or floor, `scatter()` covers them with grass, snow, crumbs or pebbles, and `sky=` turns the shot into a full picture:

```python
land(paint("#6f6a2f", bump=.5, grain=5), 1500, 1500, hills=70, rough=1, y=500)
scatter(tube([(0, 0, 0), (.6, 0, 3), (2, 0, 5.5)], [.16, .13, .02], soft("#a59a4a")), 40000, 420, 420, y=120, keep_out=9)
shoot("field.webp", 2400, 1350, sky=("#8fb7d9", "#efe6d4"), frame=[hero], at=(.72, .42), margin=.2, above=5, lens=50)
```

Run it with `blender -b --factory-startup -P scene.py -- draft` until shape and framing are right, about five seconds each. Drop `-- draft` for the final picture, about half a minute. Sizes are real centimeters, so measure or look them up. Make the label as HTML and photograph it, so its type is as good as the page's.

- Ask when and where people want it: at dusk, on the workbench, in the rain, on a set table. Put it there. The hour, the ground and the weather give the page its colors and its feeling.
- Show the thing doing something: poured, cut open, half used, in a hand's reach of what it goes with. One hero and two or three small companions.
- Render each choice from the same camera, so switching doesn't make it jump. Give the parts that change their own transparent picture and lay them over each other.
- Compose the picture for the phone as well. Usually that is a second render, not a crop.
- Look at the result at full size next to the page. Too clean? Add wear, drops, crumbs, a slight turn. Too dark? Raise `power`. Flat? Move the light to the side or lower the camera.
- Embed WebP at twice the shown size, a single thing under 200 KB, a whole place under 400 KB. `quality=` in `shoot()` sets it.

## Get it right

1. Write down the real measurements and draw to them. Wrong proportions are why drawn objects look like toys.
2. List three things a photo of it would show that yours lacks. Fix the largest, render, list again. Often it is the shadow where it touches the ground, the color that bounces back from the surface, the thickness of an edge, or the small uneven marks of how it is made.
3. One light, one direction. The object, its shadow and the page share it.
4. Vary what nature varies. Six plants, chairs or bikes with one outline are one drawing. Give each kind its own silhouette so it can be told apart at 40 px and in gray.
5. Let it carry a value: the level in the glass, the parts still missing, the hour of the light.
6. Keep all text in HTML, clear of the busy parts. Nothing crosses a word.

For a live scene: stop drawing when nothing moves, show a still without WebGL, jump to the end with reduced motion, let every drag also work with keys and give its value in words.
