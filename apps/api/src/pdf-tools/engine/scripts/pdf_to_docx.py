#!/usr/bin/env python3
import argparse
import sys


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--start-page", type=int)
    parser.add_argument("--end-page", type=int)
    args = parser.parse_args()
    if args.start_page is not None and args.start_page < 1:
        parser.error("--start-page must be at least 1")
    if args.end_page is not None and args.end_page < 1:
        parser.error("--end-page must be at least 1")
    if (
        args.start_page is not None
        and args.end_page is not None
        and args.start_page > args.end_page
    ):
        parser.error("--start-page must not exceed --end-page")

    from pdf2docx import Converter

    converter = Converter(args.input)
    try:
        options = {}
        if args.start_page is not None:
            options["start"] = args.start_page - 1
        if args.end_page is not None:
            options["end"] = args.end_page
        converter.convert(args.output, **options)
    finally:
        converter.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
