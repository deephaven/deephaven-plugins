import time
import unittest
from typing import Callable

import matplotlib

matplotlib.use("Agg")

# the first update graph cycle in the test JVM can take several seconds to start
TIMEOUT = 60


def wait_for(condition: Callable[[], bool]) -> None:
    end = time.time() + TIMEOUT
    while not condition():
        if time.time() > end:
            raise TimeoutError("condition not met")
        time.sleep(0.05)


class TableAnimationTestCase(unittest.TestCase):
    def test_update_drawn_in_creation_exec_ctx(self):
        """Frames for table updates are drawn in the context the animation was created in"""
        import matplotlib.pyplot as plt
        from deephaven import dtypes, input_table, new_table
        from deephaven.column import int_col
        from deephaven.execution_context import get_exec_ctx, make_user_exec_ctx
        from src.deephaven.plugin.matplotlib import TableAnimation

        source = input_table({"X": dtypes.int32})
        frames = []

        def draw(data, update):
            frames.append((get_exec_ctx().j_exec_ctx, list(data["X"])))

        fig = plt.figure()
        creation_ctx = make_user_exec_ctx()
        with creation_ctx:
            ani = TableAnimation(fig, source, draw)

        try:
            source.add(new_table([int_col("X", [1])]))
            wait_for(lambda: any(x == [1] for _, x in frames))
            ctx, _ = next(f for f in frames if f[1] == [1])
            self.assertTrue(ctx.equals(creation_ctx.j_exec_ctx))
        finally:
            ani.event_source.stop()
            plt.close(fig)


if __name__ == "__main__":
    unittest.main()
