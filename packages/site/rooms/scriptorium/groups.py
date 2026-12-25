"""Which pieces share a baked texture, and how each piece is laid out on it (STACKS-39).

Data only, so the driver's plain Python reads it as Blender's does.
"""

SIZE = 4096  # pixels each way, for every group's texture

GROUPS = {
    "props": ["open_book", "papers", "inkwell", "desk_candlestick", "desk_candle", "hourglass", "desk_pile", "desk_scroll", "engraving",
              "letter_a", "letter_b", "bifolio", "leaf_left", "leaf_right", "chained_book", "goblet_b", "bits"],
    "furniture": ["desk", "chair", "ladder"],
    "rug": ["large_rug", "large_rug_fringe"],
    "floor": ["floor", "fill_floor"],
    "walls": ["left_wall", "right_wall", "front_wall"],
    "vault": ["back_wall", "vault_ceiling"],
    "stone": ["vault_ribs", "column", "back_corbel", "right_corbel", "left_corbel", "corner_corbels", "window_tracery", "window_glass", "door_surround"],
    "cloth": ["tapestry_back", "right_tapestry", "small_rug", "small_rug_fringe", "throw"],
    "scans": ["globe", "capital", "jug", "stool", "goblet_a", "chest", "floor_books"],
    "far": ["cabinet", "stack_c", "scroll_jar_a", "tall_candlestick", "tall_candle", "candelabra", "middle_candle",
            "arm_candles[0]", "arm_candles[1]", "arm_candles[2]", "arm_candles[3]"],
    "left": ["hutch", "jar_1", "jar_2", "jar_3", "jar_4", "jar_5", "top_scroll_1", "top_scroll_2", "top_scroll_3", "scroll_jar_b", "stacks_ab"],
    "front": ["door", "lectern", "pot", "bench", "sconce", "wall_candle"],
    "front_floor": ["runner", "chart"],
}

# The page cuts away the outward faces of what is named `room_walls` or `room_floor`, so a viewer
# outside sees in. Only flat pieces may carry those names: the rule would also take the near side of the
# window's recess, the vault's steep feet, and the sides of the gaps in the paving, which would open to the
# sky. The paving has no underside, so it needs no cut. `room_stone_<n>` is
# for one-sided stonework, which the page leaves alone. Every other group is `room_<group>`.
NODES = {"walls": "room_walls", "floor": "room_ground", "vault": "room_stone_0", "stone": "room_stone_1"}

# the share of its triangles a finely drawn piece keeps
THIN = {"candelabra": 0.6, "desk_candlestick": 0.7, "scroll_jar_a": 0.5, "scroll_jar_b": 0.5, "corner_corbels": 0.3, "door": 0.6}

# big surfaces are cut into squares this wide (metres), which pack on the sheet where one wall would not
TILE = {"floor": 1.1, "fill_floor": 1.1, "back_wall": 1.1, "left_wall": 1.1, "right_wall": 1.1, "front_wall": 1.1,
        "vault_ceiling": 1.1, "vault_ribs": 0.8, "column": 0.8}

# pieces that come with a layout of their own, made for their shape: it is kept
OWN_LAYOUT = {"chair", "chest", "cabinet", "hourglass", "globe", "jug", "capital", "chained_book", "stool", "goblet_a", "goblet_b", "door",
              "large_rug_fringe", "small_rug_fringe"}

# a piece's share of its sheet follows how near it is to the start view. The room's shell runs close
# past that view, behind it, and does not earn a big share by that, nor do the pieces by the front wall:
# these say how far to call them
REACH = {"back_wall": 2.4, "right_wall": 3.0, "left_wall": 3.2, "front_wall": 3.2, "vault_ceiling": 3.6, "floor": 2.4,
         "fill_floor": 2.8, "stacks_ab": 2.6, "door": 2.6, "door_surround": 3.2, "lectern": 2.2, "runner": 2.4, "chart": 2.0, "corner_corbels": 5.0}

# the angle a surface may turn before the unwrap starts a new patch; cloth turns softly everywhere, and at
# these angles little of it lands on itself. `bake_group.py` moves what does
ANGLE, ANGLE_OF = 66, {"cloth": 55, "front_floor": 30, "rug": 45}
