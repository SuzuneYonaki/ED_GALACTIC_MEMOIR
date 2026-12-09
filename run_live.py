"""Entry point for ED GALACTIC MEMOIR LIVE (lightweight live companion mode)."""
import os

os.environ["ED_MEMOIR_MODE"] = "live"

from run import main


if __name__ == "__main__":
    main()
