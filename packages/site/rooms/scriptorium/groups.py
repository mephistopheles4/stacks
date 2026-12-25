"""Which pieces share a baked texture, and how each piece is laid out on it (STACKS-39).

Data only, so the driver's plain Python reads it as Blender's does.
"""

SIZE = 4096  # pixels each way, for every group's texture

GROUPS = {
    "props": ["open_book", "papers", "inkwell", "desk_candlestick", "desk_candle", "hourglass", "desk_pile", "desk_scroll", "engraving",
              "letter_a", "letter_b", "bifolio", "leaf_left", "leaf_right", "chained_book", "goblet_b", "bits"],
    "furniture": ["desk", "chair", "ladder"],
    "rug": ["large_rug", "fringe"],
    "floor": ["floor", "fill_floor"],
    "walls": ["back_wall", "right_wall"],
    "far_walls": ["left_wall", "fill_front", "fill_top", "vault_ceiling"],
    "stone": ["vault_ribs", "column", "back_corbel", "right_corbel", "left_corbel", "window_tracery", "window_glass"],
    "cloth": ["tapestry_back", "right_tapestry", "small_rug", "throw"],
    "scans": ["globe", "capital", "jug", "stool", "goblet_a", "chest", "floor_books"],
    "far": ["cabinet", "stack_c", "scroll_jar_a", "tall_candlestick", "tall_candle", "candelabra", "middle_candle",
            "arm_candles[0]", "arm_candles[1]", "arm_candles[2]", "arm_candles[3]"],
    "left": ["hutch", "jar_1", "jar_2", "jar_3", "jar_4", "jar_5", "top_scroll_1", "top_scroll_2", "top_scroll_3", "scroll_jar_b", "stacks_ab"],
}

# the share of its triangles a finely drawn piece keeps
THIN = {"small_rug": 0.35, "candelabra": 0.6, "desk_candlestick": 0.7, "scroll_jar_a": 0.5, "vault_ribs": 0.6}

# big surfaces are cut into squares this wide (metres), which pack on the sheet where one wall would not
TILE = {"floor": 1.1, "fill_floor": 1.1, "back_wall": 1.1, "left_wall": 1.1, "right_wall": 1.1, "fill_front": 1.1, "fill_top": 1.1,
        "vault_ceiling": 1.1, "vault_ribs": 0.8, "column": 0.8}

# scans that come with a layout of their own, made for their shape: it is kept
OWN_LAYOUT = {"chair", "chest", "cabinet", "hourglass", "globe", "jug", "capital", "chained_book", "stool", "goblet_a", "goblet_b"}

# a piece's share of its sheet follows how near it is to the start view. The room's shell runs close
# past that view, behind it, and does not earn a big share by that: these say how far to call it
REACH = {"back_wall": 2.4, "right_wall": 3.0, "left_wall": 3.2, "fill_front": 5.0, "fill_top": 5.0, "vault_ceiling": 3.6, "floor": 2.4,
         "fill_floor": 2.8, "stacks_ab": 2.6}

# the angle a surface may turn before the unwrap starts a new patch; cloth turns softly everywhere
ANGLE, ANGLE_OF = 66, {"cloth": 45}
