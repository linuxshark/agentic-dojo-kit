.PHONY: test lint

test:
	uv run pytest

lint: test
	uv run ruff check .

VERSION := 1
