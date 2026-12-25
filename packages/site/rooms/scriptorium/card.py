"""Cycles on the graphics card. A preference, so every Blender process has to ask for it (STACKS-39).

Not called `gpu`: Blender has a module of that name.
"""
import bpy


def use(scene):
    scene.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"
    p.get_devices()
    for d in p.devices:
        d.use = d.type != "CPU"
    scene.cycles.device = "GPU"
