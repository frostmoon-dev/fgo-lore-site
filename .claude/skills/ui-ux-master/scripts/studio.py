"""A photo studio for product pictures. Runs inside Blender, all sizes in centimetres.

Write scene.py, then: blender -b --factory-startup -P scene.py        (add -- draft for a quick look)

    import sys; sys.path.insert(0, "/path/to/this/folder")
    from studio import *
    bottle = lathe([(0, 0), (3, 0), (3.2, .4), (3.2, 11), (1.2, 15), (1.2, 19)], glass())
    sauce = lathe([(0, .3), (2.9, .3), (2.9, 10.8), (1, 14.6), (1, 16)], liquid("#c22a10", bits="#f2c46b"))
    label = wrap("label.png", radius=3.23, bottom=2.5, height=6)
    shoot("bottle.webp", 1200, 1500, page=PAGE)                      a thing to lay over the page in its color PAGE

    field = land(paint("#7d8a3a", bump=.4, grain=6), 900, 900, hills=30)      or a whole place with ground and sky
    scatter(tube([(0, 0, 0), (1, 0, 7), (3, 0, 12)], [.25, .2, .02], soft("#8f9a45")), 30000, 500, 400)
    shoot("field.webp", 2400, 1350, sky=("#8fb7d9", "#e9e4d8"), frame=[bottle])

z is up and the camera looks from the front, from -y. Shapes return an object for place() and copy().
"""
import math
import random
import sys
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector, noise

DRAFT = "draft" in sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else False
CM = 0.1
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
random.seed(7)


# Materials. Colors are the hex values of the page.

def color(hex_):
    parts = [int(hex_.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*[c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in parts], 1)


def paint(hex_, rough=.45, coat=0, uneven=.02, bump=0, grain=1.5, stretch=(1, 1, 1), second=None, sharp=0, **more):
    """The base of every material. uneven varies the brightness, bump the surface. grain is the size of both in cm.
    second mixes in another color: softly, or as separate spots when sharp is near 1."""
    m = bpy.data.materials.new("paint")
    m.use_nodes = True
    tree = m.node_tree
    shader = tree.nodes["Principled BSDF"]
    values = {"Base Color": color(hex_), "Roughness": rough, "Coat Weight": coat, "Coat Roughness": .06, **more}
    for name, value in values.items():
        shader.inputs[name].default_value = value
    place_ = tree.nodes.new("ShaderNodeTexCoord")
    scale = tree.nodes.new("ShaderNodeMapping")
    scale.inputs["Scale"].default_value = [s / (grain * CM) for s in stretch]
    each = tree.nodes.new("ShaderNodeObjectInfo")  # copies of one thing get their own grain and spots
    shift = tree.nodes.new("ShaderNodeMath")
    shift.operation, shift.inputs[1].default_value = "MULTIPLY", 60
    tree.links.new(each.outputs["Random"], shift.inputs[0])
    tree.links.new(shift.outputs[0], scale.inputs["Location"])
    cloud = tree.nodes.new("ShaderNodeTexNoise")
    cloud.inputs["Detail"].default_value = 1 if sharp else 6
    tree.links.new(place_.outputs["Object"], scale.inputs["Vector"])
    tree.links.new(scale.outputs["Vector"], cloud.inputs["Vector"])
    spread = tree.nodes.new("ShaderNodeMapRange")
    spread.inputs["From Min"].default_value, spread.inputs["From Max"].default_value = (.3 + .3 * sharp, .7 - .07 * sharp)
    tree.links.new(cloud.outputs["Fac"], spread.inputs["Value"])
    mix = tree.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    first = color(hex_)
    other = color(second) if second else tuple(min(1, c * (1 + 2 * uneven)) for c in first[:3]) + (1,)
    mix.inputs[6].default_value = first if second else tuple(c * (1 - 2 * uneven) for c in first[:3]) + (1,)
    mix.inputs[7].default_value = other
    tree.links.new(spread.outputs["Result"], mix.inputs[0])
    tree.links.new(mix.outputs[2], shader.inputs["Base Color"])
    if bump:
        relief = tree.nodes.new("ShaderNodeBump")
        relief.inputs["Strength"].default_value = bump
        relief.inputs["Distance"].default_value = grain * CM * .25
        tree.links.new(cloud.outputs["Fac"], relief.inputs["Height"])
        tree.links.new(relief.outputs["Normal"], shader.inputs["Normal"])
    return m


def glass(hex_="#ffffff"):
    return paint(hex_, rough=.01, uneven=0, IOR=1.45, **{"Transmission Weight": 1})


def liquid(hex_, bits=None, clear=False):
    """Sauce, oil or soup. clear=True for juice, tea and drinks. bits are seeds or pulp in a second color."""
    if clear:
        return paint(hex_, rough=.02, uneven=0, IOR=1.33, **{"Transmission Weight": .92})
    return paint(hex_, rough=.3, coat=.5, bump=0 if bits else .1, grain=.8, second=bits, sharp=.95 if bits else 0, uneven=.14)


def metal(hex_="#c9ccd0", rough=.22, brushed=False):
    return paint(hex_, rough=rough, uneven=.03, bump=.12 if brushed else 0, grain=.12, stretch=(1, 1, .02) if brushed else (1, 1, 1), Metallic=1)


def ceramic(hex_, speckle=None, glazed=True):
    return paint(hex_, rough=.35 if glazed else .8, coat=.8 if glazed else 0, second=speckle, sharp=1 if speckle else 0, grain=.35, uneven=.05, bump=.05)


def wood(hex_="#b98552", dark="#7d4f2a", rough=.5):
    """The grain runs from left to right. For a table or a floor use boards()."""
    m = paint(hex_, rough=rough, second=dark, grain=.5, stretch=(.03, 1, 1), bump=.25)
    tree = m.node_tree
    fibres = next(n for n in tree.nodes if n.type == "MIX")
    rings = tree.nodes.new("ShaderNodeTexWave")
    rings.wave_type, rings.bands_direction = "BANDS", "Y"
    for name, value in (("Scale", .035), ("Distortion", 16), ("Detail", 4), ("Detail Scale", .35), ("Detail Roughness", .55)):
        rings.inputs[name].default_value = value
    tree.links.new(next(n for n in tree.nodes if n.type == "MAPPING").outputs["Vector"], rings.inputs["Vector"])
    share = tree.nodes.new("ShaderNodeMath")  # half fine fibres, half year rings
    share.operation, share.inputs[1].default_value = "MULTIPLY_ADD", .5
    half = tree.nodes.new("ShaderNodeMath")
    half.operation, half.inputs[1].default_value = "MULTIPLY", .3
    spread = next(n for n in tree.nodes if n.type == "MAP_RANGE")
    tree.links.new(spread.outputs["Result"], half.inputs[0])
    tree.links.new(rings.outputs["Fac"], share.inputs[0])
    tree.links.new(half.outputs[0], share.inputs[2])
    tone = tree.nodes.new("ShaderNodeMath")  # no two boards are equally dark
    tone.operation, tone.inputs[1].default_value = "MULTIPLY_ADD", .28
    tree.links.new(next(n for n in tree.nodes if n.type == "OBJECT_INFO").outputs["Random"], tone.inputs[0])
    tree.links.new(share.outputs[0], tone.inputs[2])
    tree.links.new(tone.outputs[0], fibres.inputs[0])
    return m


def cloth(hex_):
    return paint(hex_, rough=.95, bump=.5, grain=.08, uneven=.12, **{"Sheen Weight": .6})


def soft(hex_, rough=.35):
    """Wax, soap, cheese, fruit, leaves, skin of a chilli. Light goes a little way in."""
    return paint(hex_, rough=rough, coat=.3, bump=.05, grain=2, uneven=.12,
                 **{"Subsurface Weight": .25, "Subsurface Radius": (.12, .06, .03), "Subsurface Scale": .3})


def printed(file, rough=.5):
    """A material that shows a picture, for labels, screens, book covers and packaging."""
    m = paint("#ffffff", rough=rough, uneven=0)
    tree = m.node_tree
    picture = tree.nodes.new("ShaderNodeTexImage")
    picture.image = bpy.data.images.load(str(Path(file).resolve()))
    shader = tree.nodes["Principled BSDF"]
    tree.links.new(picture.outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(picture.outputs["Alpha"], shader.inputs["Alpha"])
    return m


# Shapes

def mesh(points, faces, material, smooth=True, uv=None):
    data = bpy.data.meshes.new("shape")
    data.from_pydata([[c * CM for c in p] for p in points], [], faces)
    if uv:
        layer = data.uv_layers.new()
        for loop in data.loops:
            layer.data[loop.index].uv = uv[loop.vertex_index]
    data.polygons.foreach_set("use_smooth", [smooth and len(p.vertices) == 4 for p in data.polygons])
    data.materials.append(material)
    thing = bpy.data.objects.new("shape", data)
    scene.collection.objects.link(thing)
    return thing


def rounded(points, steps=8):
    """A smooth curve through the points. Repeat a point to keep its corner."""
    path = [points[0], *points, points[-1]]
    out = []
    for a, b, c, d in zip(path, path[1:], path[2:], path[3:]):
        if b == c:
            continue
        for i in range(steps):
            t = i / steps
            out.append(tuple(.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3)
                             for p, q, r, s in zip(a, b, c, d)))
    return out + [points[-1]]


def lathe(profile, material, wall=0, curve=True, wobble=0, around=128):
    """Turn (radius, height) points around the middle: bottles, cups, bowls, wheels, lamps, knobs.
    wall makes it hollow, open at the top. wobble makes it look thrown or poured by hand."""
    line = [(max(r, .001), z) for r, z in (rounded(profile) if curve else profile)]
    if wall:
        inside = [(max(r - wall, .001), max(z, line[0][1] + wall)) for r, z in reversed(line)]
        line = line + [(line[-1][0] - wall / 2, line[-1][1] + wall * .4)] + inside
    points = []
    for r, z in line:
        for i in range(around):
            a = 2 * math.pi * i / around
            k = 1 + wobble * noise.noise((math.cos(a), math.sin(a), z * .15))
            points.append((r * k * math.cos(a), r * k * math.sin(a), z))
    faces = [(j * around + i, j * around + (i + 1) % around, (j + 1) * around + (i + 1) % around, (j + 1) * around + i)
             for j in range(len(line) - 1) for i in range(around)]
    faces.append(tuple(reversed(range(around))))
    if not wall:
        faces.append(tuple((len(line) - 1) * around + i for i in range(around)))
    return mesh(points, faces, material)


def wrap(file, radius, bottom, height, material=None):
    """A printed label around a bottle, jar or can. Its width follows from the picture."""
    material = material or printed(file)
    picture = bpy.data.images.load(str(Path(file).resolve()), check_existing=True)
    angle = min(height * picture.size[0] / picture.size[1] / radius, 2 * math.pi)
    n = 64
    points = [(radius * math.sin(angle * (i / n - .5)), -radius * math.cos(angle * (i / n - .5)), bottom + height * j) for j in (0, 1) for i in range(n + 1)]
    return mesh(points, [(i, i + 1, i + n + 2, i + n + 1) for i in range(n)], material, uv=[(i / n, j) for j in (0, 1) for i in range(n + 1)])


def box(width, depth, height, material, edge=.15):
    """Stands on the ground, centred. edge is the radius of its corners."""
    w, d = width / 2, depth / 2
    points = [(x, y, z) for z in (0, height) for x, y in ((-w, -d), (w, -d), (w, d), (-w, d))]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    thing = mesh(points, faces, material)
    return bevel(thing, edge)


def bevel(thing, edge):
    if edge:
        round_ = thing.modifiers.new("edge", "BEVEL")
        round_.width, round_.segments = edge * CM, 5
        thing.data.polygons.foreach_set("use_smooth", [True] * len(thing.data.polygons))
        thing.modifiers.new("shade", "WEIGHTED_NORMAL")
    return thing


def sheet(width, height, material, curl=0):
    """A card, page, photo or screen that stands upright and faces the camera. Shows a printed() picture whole."""
    n = 32
    points = [(width * (i / n - .5), curl * (2 * i / n - 1) ** 2, height * j) for j in (0, 1) for i in range(n + 1)]
    return mesh(points, [(i, i + 1, i + n + 2, i + n + 1) for i in range(n)], material, uv=[(i / n, j) for j in (0, 1) for i in range(n + 1)])


def tube(points, radius, material, around=24):
    """A pipe, stem, handle, cable or chilli along 3D points. radius is one number or one per point."""
    radii = radius if isinstance(radius, (list, tuple)) else [radius] * len(points)
    line = rounded([(*p, r) for p, r in zip(points, radii)], 10)
    side, rings = Vector((0, 0, 1)), []
    for i, p in enumerate(line):
        ahead = (Vector(line[min(i + 1, len(line) - 1)][:3]) - Vector(line[max(i - 1, 0)][:3])).normalized()
        side = side - ahead * side.dot(ahead)
        side = (side if side.length > .01 else ahead.orthogonal()).normalized()
        other = ahead.cross(side)
        rings += [Vector(p[:3]) + max(p[3], .005) * (side * math.cos(a) + other * math.sin(a)) for a in (2 * math.pi * k / around for k in range(around))]
    faces = [(j * around + i, j * around + (i + 1) % around, (j + 1) * around + (i + 1) % around, (j + 1) * around + i)
             for j in range(len(line) - 1) for i in range(around)]
    ends = [tuple(reversed(range(around))), tuple((len(line) - 1) * around + i for i in range(around))]
    return mesh([tuple(p) for p in rings], faces + ends, material)


def cut(outline, depth, material, edge=.05, holes=()):
    """Cut a flat outline of (x, z) points out of a plate: gears, tools, leaves, letters, brackets, frames."""
    curve = bpy.data.curves.new("cut", "CURVE")
    curve.dimensions, curve.fill_mode, curve.extrude = "2D", "BOTH", depth / 2 * CM
    curve.bevel_depth, curve.bevel_resolution = edge * CM, 4
    for ring in (outline, *holes):
        line = curve.splines.new("POLY")
        line.points.add(len(ring) - 1)
        line.points.foreach_set("co", [c for x, z in ring for c in (x * CM, z * CM, 0, 1)])
        line.use_cyclic_u = True
    curve.materials.append(material)
    thing = bpy.data.objects.new("cut", curve)
    thing.matrix_world = Matrix.Rotation(math.pi / 2, 4, "X")
    scene.collection.objects.link(thing)
    return thing


def group(*things):
    """Several shapes that move as one, such as a bottle with its sauce, label and cap."""
    holder = bpy.data.objects.new("group", None)
    scene.collection.objects.link(holder)
    for thing in things:
        thing.parent = holder
    return holder


def place(thing, x=0, y=0, z=0, turn=0, lean=0, tip=0, size=1):
    """Move to x, y, z. turn around the vertical, lean to the side, tip toward the camera, in degrees."""
    move = Matrix.LocRotScale(Vector((x, y, z)) * CM, None, None)
    turns = Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Rotation(math.radians(lean), 4, "Y") @ Matrix.Rotation(math.radians(tip), 4, "X")
    thing.matrix_world = move @ turns @ Matrix.Scale(size, 4) @ thing.matrix_world
    return thing


def copy(thing):
    twin = thing.copy()
    scene.collection.objects.link(twin)
    for child in [o for o in scene.objects if o.parent == thing]:
        copy(child).parent = twin
    return twin


LAND = []


def land(material, wide, deep, hills=0, rough=0, y=0):
    """Ground for a whole place: snow, sand, a meadow, a wall seen from above. For a table use boards(). hills and rough are heights in cm.
    Everything placed later by scatter() stands on it. height(x, y) tells where the ground is."""
    LAND[:] = [hills, rough, wide]
    n = 160
    points = [(wide * (i / n - .5), y + deep * (j / n - .5), 0) for j in range(n + 1) for i in range(n + 1)]
    points = [(a, b, height(a, b)) for a, b, _ in points]
    faces = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)]
    ground = mesh(points, faces, material)
    ground["land"] = True
    return ground


def boards(material, wide=260, deep=130, board=14, y=20):
    """A table, a floor or a shelf made of boards that run from left to right, its top at height 0."""
    count = max(1, round(deep / board))
    return group(*[place(box(wide + random.uniform(-1, 1), board - .22, 3, material, .07), y=y + (n - (count - 1) / 2) * board, z=-3 - random.random() * .05) for n in range(count)])


def height(x, y):
    if not LAND:
        return 0
    hills, rough, wide = LAND
    far = min(1, math.hypot(x, y) / (wide * .25))  # flat in the middle, where the thing stands
    return hills * far * noise.noise((x / wide * 3, y / wide * 3, 1)) * 2 + rough * noise.noise((x / 9, y / 9, 5))


def scatter(thing, count, wide, deep, x=0, y=0, size=(.7, 1.3), keep_out=0):
    """Many copies over an area: grass, pebbles, crumbs, petals, snow. keep_out leaves a circle free around x, y."""
    shapes = [thing] if thing.type != "EMPTY" else [o for o in scene.objects if o.parent == thing]
    corners(shapes)
    start = [o.matrix_world.copy() for o in shapes]
    for _ in range(count):
        a, b = x + wide * (random.random() - .5), y + deep * (random.random() - .5)
        if math.hypot(a - x, b - y) < keep_out:
            continue
        move = Matrix.Translation(Vector((a, b, height(a, b))) * CM) @ Matrix.Rotation(random.random() * 2 * math.pi, 4, "Z") @ Matrix.Scale(random.uniform(*size), 4)
        for shape, matrix in zip(shapes, start):
            twin = bpy.data.objects.new("bit", shape.data)
            twin.matrix_world = move @ matrix
            twin["land"] = True
            scene.collection.objects.link(twin)
    for shape in shapes:
        bpy.data.objects.remove(shape)


# The picture

def corners(things):
    bpy.context.view_layer.update()
    return [o.matrix_world @ Vector(c) for o in things for c in o.bound_box]


def lamp(aim, spot, wide, high, power, tint):
    data = bpy.data.lights.new("lamp", "AREA")
    data.shape, data.size, data.size_y, data.energy, data.color = "RECTANGLE", wide, high, power, color(tint)[:3]
    thing = bpy.data.objects.new("lamp", data)
    thing.location = aim + spot
    thing.rotation_euler = (-spot).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(thing)


def room(page, strength, sky=None):
    """A bright ceiling, a darker wall and a floor in the page's color, for metal and glass to reflect. Or a sky."""
    world = bpy.data.worlds.new("room")
    world.use_nodes = True
    tree = world.node_tree
    where = tree.nodes.new("ShaderNodeTexCoord")
    height = tree.nodes.new("ShaderNodeSeparateXYZ")
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    half = tree.nodes.new("ShaderNodeMapRange")
    half.inputs["From Min"].default_value = -1
    tree.links.new(where.outputs["Generated"], height.inputs[0])
    tree.links.new(height.outputs["Z"], half.inputs["Value"])
    tree.links.new(half.outputs["Result"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], tree.nodes["Background"].inputs[0])
    if sky:
        for at in [e for e in ramp.color_ramp.elements][1:-1]:
            ramp.color_ramp.elements.remove(at)
        first, last = ramp.color_ramp.elements
        first.position, first.color, last.position, last.color = .5, color(sky[1]), .63, color(sky[0])
        tree.nodes["Background"].inputs[1].default_value = strength
        scene.world = world
        return
    windows = tree.nodes.new("ShaderNodeTexNoise")  # bright and dark patches, or metal looks like paint
    windows.inputs["Scale"].default_value, windows.inputs["Detail"].default_value = 2.2, 1
    contrast = tree.nodes.new("ShaderNodeMapRange")
    for name, value in {"From Min": .38, "From Max": .64, "To Min": .12 * strength, "To Max": 2.1 * strength}.items():
        contrast.inputs[name].default_value = value
    tree.links.new(where.outputs["Generated"], windows.inputs["Vector"])
    tree.links.new(windows.outputs["Fac"], contrast.inputs["Value"])
    tree.links.new(contrast.outputs["Result"], tree.nodes["Background"].inputs[1])
    first, last = ramp.color_ramp.elements
    first.position, first.color = .46, color(page)
    last.position, last.color = .95, (1.6, 1.65, 1.7, 1)
    for at, gray in ((.5, .22), (.62, .5), (.7, 1.1)):
        ramp.color_ramp.elements.new(at).color = (gray, gray, gray * 1.03, 1)
    scene.world = world


def fade(file, margin):
    """Let the shadow run out inside the margin, so the picture has no visible edge on the page."""
    import numpy
    picture = bpy.data.images.load(str(file))
    w, h = picture.size
    pixels = numpy.empty(w * h * 4, numpy.float32)
    picture.pixels.foreach_get(pixels)
    pixels = pixels.reshape(h, w, 4)
    x, y = (numpy.minimum(numpy.arange(n), numpy.arange(n)[::-1]) / (n * margin) for n in (w, h))
    edge = numpy.clip(numpy.minimum(x[None, :], y[:, None]), 0, 1)
    pixels[..., 3] *= edge * edge * (3 - 2 * edge)
    picture.pixels.foreach_set(pixels.ravel())
    return picture


def shoot(file, width, height_, page="#f4f4f2", shadow=True, sky=None, frame=None, at=(.5, .5), light="left", above=8, around=0, lens=85, margin=.08, warmth=.3, power=1, focus=None, samples=160, quality=84):
    """Light everything in the scene, frame it and save a transparent .webp or .png to lay over the page.

    page     the color of the page behind the picture. It bounces back onto the thing, so both belong together.
    shadow   keep the soft shadow on the ground. It fades out before the edge of the picture.
    sky      (color above, color at the horizon) makes a full picture with the ground from land() instead.
             frame lists the things the camera frames, margin .3 leaves room around them, and
             at=(.7, .35) puts them right and low, so the page's text has the calm part.
    light    side of the large window light: "left", "right" or "back"
    above, around   where the camera stands, in degrees. lens 35 is close and dramatic, 135 flat and calm.
    focus    a shape to focus on. Everything nearer or farther gets soft.
    """
    height = height_
    things = [o for o in scene.objects if o.type in ("MESH", "CURVE") and "land" not in o]
    if frame:
        things = [o for o in things if any(o == f or o.parent == f for f in frame)]
    box_ = corners(things)
    low = Vector(min(p[i] for p in box_) for i in range(3))
    high = Vector(max(p[i] for p in box_) for i in range(3))
    middle, reach = (low + high) / 2, (high - low).length / 2

    warm = "#%02x%02x%02x" % (255, round(255 - 26 * warmth), round(255 - 70 * warmth))
    side = {"left": -1, "right": 1, "back": -1}[light]
    depth = 1.6 if light == "back" else -1.7
    unit = 32 * reach * reach * power
    if not sky:
        lamp(middle, Vector((side * 2.2, depth, 2.1)) * reach * 1.6, 1.7 * reach, 2.3 * reach, 5.2 * unit, warm)
        lamp(middle, Vector((-side * 2.4, -.6, .7)) * reach * 1.6, .5 * reach, 3 * reach, 1.5 * unit, "#dfeaff")
        lamp(middle, Vector((-side * .4, 2.2, 2.2)) * reach * 1.6, 3 * reach, 1 * reach, 2 * unit, "#ffffff")
    room(page, (1 if sky else .55) * power, sky)
    if sky:
        sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        sun.data.energy, sun.data.angle, sun.data.color = 4 * power, .03, color(warm)[:3]
        sun.rotation_euler = (-Vector((side * 1.4, depth * .8, 1.1))).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(sun)
    else:
        bpy.ops.mesh.primitive_plane_add(size=400 * reach, location=(middle.x, middle.y, low.z))
        floor = bpy.context.object
        floor.data.materials.append(paint(page, rough=.8, uneven=0))
        floor.is_shadow_catcher = shadow
        floor.visible_camera = shadow

    eye = bpy.data.cameras.new("eye")
    eye.lens, eye.sensor_width, eye.clip_end = lens, 36, 1000 * reach
    eye.sensor_fit = "HORIZONTAL" if width >= height else "VERTICAL"
    camera = bpy.data.objects.new("eye", eye)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scale = .5 if DRAFT else 1
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = round(width * scale), round(height * scale), 100
    a, b = math.radians(around), math.radians(above)
    back = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
    camera.rotation_euler = (-back).to_track_quat("-Z", "Y").to_euler()
    far = reach * lens / 10
    for _ in range(12):
        camera.location = middle + back * far
        bpy.context.view_layer.update()
        seen = [world_to_camera_view(scene, camera, p) for p in box_]
        x0, x1, y0, y1 = min(p.x for p in seen), max(p.x for p in seen), min(p.y for p in seen), max(p.y for p in seen)
        far *= max(x1 - x0, y1 - y0) / (1 - 2 * margin)
        longest = max(width, height)
        eye.shift_x += ((x0 + x1) / 2 - at[0]) * width / longest
        eye.shift_y += ((y0 + y1) / 2 - at[1]) * height / longest
    if focus:
        eye.dof.use_dof, eye.dof.aperture_fstop = True, 1.2
        near = corners([o for o in things if o == focus or o.parent == focus])
        eye.dof.focus_distance = min((camera.matrix_world.inverted() @ p).length for p in near)

    scene.render.engine = "CYCLES"
    settings = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            settings.compute_device_type = kind
            settings.get_devices()
        except TypeError:
            continue
        if any(d.type == kind for d in settings.devices):
            for d in settings.devices:
                d.use = d.type == kind
            scene.cycles.device = "GPU"
            break
    scene.cycles.samples = 24 if DRAFT else samples
    scene.cycles.use_denoising = True
    scene.cycles.transmission_bounces = 12
    scene.cycles.sample_clamp_indirect = 6
    scene.view_settings.view_transform = "Khronos PBR Neutral"  # keeps the page's colors
    scene.render.film_transparent = not sky
    out = Path(file).resolve()
    kind = "WEBP" if out.suffix == ".webp" else "PNG"
    saved = scene.render.image_settings
    saved.color_mode = "RGB" if sky else "RGBA"
    if sky:
        saved.file_format, saved.quality = kind, quality
        scene.render.filepath = str(out)
        bpy.ops.render.render(write_still=True)
    else:
        raw = out.with_name(out.stem + ".raw.png")
        saved.file_format = "PNG"
        scene.render.filepath = str(raw)
        bpy.ops.render.render(write_still=True)
        picture = fade(raw, margin * .9)
        picture.file_format = kind
        picture.save(filepath=str(out), quality=quality)
        raw.unlink()
    print("saved", out)
