# One-command local demo: `make demo` builds the engine and the site, then serves it.
DEMO_PORT ?= 4173
export DEMO_PORT

.PHONY: install lint test build fetch-data demo-build demo e2e screenshot clean

install:
	npm ci
	npm --prefix demo ci

lint:
	npm run lint

test:
	npm run test:coverage

build:
	npm run build

fetch-data:
	npm run fetch-data

demo-build: install
	npm run demo:build

demo: demo-build
	@echo "ModelShift demo: http://127.0.0.1:$(DEMO_PORT)/"
	npm --prefix demo run preview

e2e:
	npm run e2e

screenshot:
	npm run screenshot

clean:
	rm -rf dist coverage reports demo/dist demo/public/data
