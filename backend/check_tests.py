"""Run the post-build Python suite with every evidence fixture required."""

import sys
import unittest


def main():
    # Pre-build unit tests can skip private recordings. After generating the
    # request triplets and trials, a skip means that CI lost coverage.
    suite = unittest.defaultTestLoader.discover("tests")
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    if not result.testsRun or result.skipped:
        print("Incomplete evidence checks. Run request:check and build with NumPy available.",
              file=sys.stderr)
        return 1
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
