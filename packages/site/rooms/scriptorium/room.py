"""The whole scriptorium in one Blender scene: the models, the light and the start view (STACKS-39)."""
import math

import bpy
from mathutils import Vector

import dress
import kit
import layout
import shapes

FIRE = (1.0, 0.56, 0.24)
CANDLE = {"desk_candle": 26, "tall_candle": 17, "wall_candle": 22}  # watts; every other flame is 9
TARGET = Vector((0.95, -1.75, 1.0))  # what the start view is measured from; it looks a little left of it
BACK = Vector((0.418, -0.876, 0.239)).normalized()


def _lamp(kind, name, at, power, colour):
    d = bpy.data.lights.new(name, kind)
    d.energy, d.color = power, colour
    o = bpy.data.objects.new(name, d)
    kit.scene.collection.objects.link(o)
    o.location = at
    o.visible_camera = False
    return o


def _window(name, at, power, colour, size, aim):
    o = _lamp("AREA", name, at, power, colour)
    o.data.shape = "RECTANGLE"
    o.data.size, o.data.size_y = size
    o.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    return o


def _only(lamp, pieces, but=False):
    """Let a lamp light these pieces and no other, or every piece but these."""
    c = bpy.data.collections.new(lamp.name + "_lights")
    for name in pieces:
        c.objects.link(kit.OBJ[name])
    lamp.light_linking.receiver_collection = c
    if but:
        for q in c.collection_objects:
            q.light_linking.link_state = "EXCLUDE"


def light():
    for name, at in shapes.FLAMES.items():
        _lamp("POINT", "fire_" + name, at + Vector((0, 0, 0.012)), CANDLE.get(name, 9), FIRE).data.shadow_soft_size = 0.016
    # Late daylight. The window's lamp hangs an arm's length from the cabinet and would burn its corner
    # white, so `window_near`, a weaker one in the same place, lights the cabinet alone.
    for name, power, near in (("window", 130, False), ("window_near", 22, True)):
        _only(_window(name, (-2.35, -0.05, 1.95), power, (0.80, 0.90, 1.0), (1.0, 1.7), (-0.6, -3.0, 0.4)), ["cabinet"], but=not near)
    # a second, unseen window to the front left lights the desk
    _window("daylight", (-2.0, -5.3, 2.9), 200, (1.0, 0.90, 0.78), (1.3, 1.3), (1.1, -1.9, 0.9))
    world = bpy.data.worlds.new("dusk")
    kit.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.03, 0.03, 0.035, 1)


def aim(at, target):
    camera = kit.scene.camera
    camera.location = at
    camera.rotation_euler = (Vector(at) - Vector(target)).to_track_quat("Z", "Y").to_euler()
    bpy.context.view_layer.update()


def start_view():
    """The view the owner chose: from the right, over the desk."""
    d = bpy.data.cameras.new("start")
    d.sensor_fit, d.angle = "VERTICAL", math.radians(47)
    kit.scene.camera = bpy.data.objects.new("start", d)
    kit.scene.collection.objects.link(kit.scene.camera)
    aim(TARGET + BACK * 3.3, (0.60, -1.75, 1.0))  # away from the bare right wall


def build():
    shapes.load()
    layout.lay_out(dress.dress())
    light()
    start_view()
    # last: the carpet builder saves a picture through the scene, which resets the look
    kit.scene.view_settings.view_transform = "AgX"
    kit.scene.view_settings.look = "AgX - Medium High Contrast"
