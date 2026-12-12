GOALS := $(or $(MAKECMDGOALS),all)

# The SDK reads the same OCI archive during ingredient discovery and packing.
# Hold the checkout lock for the entire invocation, including recursive SDK
# targets. One combined x86/arm build still needs just one BuildKit run.
ifneq ($(FAUCET_LOCKED_DIR),$(CURDIR))
.PHONY: faucet-build $(GOALS)
$(GOALS): faucet-build ;
faucet-build:
	@flock . $(MAKE) --no-print-directory FAUCET_LOCKED_DIR="$(CURDIR)" $(GOALS)
else

ARCHES := x86 arm
FORK ?= ../rbitcoin-space
FORK_URL := https://github.com/remcoros/rbitcoin-space.git
IMAGE_SPEC := startos/manifest/image.json
FORK_REVISION := $(shell jq -er '.revision | select(test("^[0-9a-f]{40}$$"))' $(IMAGE_SPEC))
ifeq ($(FORK_REVISION),)
$(error Expected a full Git commit in $(IMAGE_SPEC))
endif

# CI invokes a single architecture on each native runner. A combined build
# cross-compiles arm64 on x86. Pass both platforms to the same BuildKit run.
ifeq ($(filter-out x86 x86_64 arch/x86_64 %_x86_64.s9pk,$(GOALS)),)
PLATFORMS := linux/amd64
else ifeq ($(filter-out arm arm64 aarch64 arch/aarch64 %_aarch64.s9pk,$(GOALS)),)
PLATFORMS := linux/arm64
else
PLATFORMS := linux/amd64,linux/arm64
endif

include node_modules/@start9labs/start-sdk/s9pk.mk

# The SDK discovers ingredients from the last bundle. On a clean checkout the
# bundle doesn't exist yet. Build once per invocation, even with both targets.
ifeq ($(shell jq -r '.source.ociLayout.path // empty' $(IMAGE_SPEC)),./faucet.oci.tar)
$(BASE_NAME)_x86_64.s9pk $(BASE_NAME)_aarch64.s9pk $(BASE_NAME).s9pk: image
endif

.PHONY: image image-dev
image:
	@set -eu; tmp=$$(mktemp -d ./faucet.oci.tar.build.XXXXXXXX); trap 'rm -rf "$$tmp"' EXIT; \
		repo="$(FORK)"; rev="$(FORK_REVISION)"; \
		if ! git -C "$$repo" cat-file -e "$$rev^{commit}" 2>/dev/null; then \
			repo="$$tmp/source"; \
			git init -q "$$repo"; \
			git -C "$$repo" fetch --no-tags --depth=1 "$(FORK_URL)" "$$rev"; \
		fi; \
		test "$$(git -C "$$repo" rev-parse --verify "$$rev^{commit}")" = "$$rev"; \
		git -C "$$repo" archive --format=tar "$$rev" > "$$tmp/context.tar"; \
		docker buildx build --platform "$(PLATFORMS)" --build-arg SOURCE_REVISION="$$rev" \
			--provenance=false --output "type=oci,dest=$$tmp/image.tar" - < "$$tmp/context.tar"; \
		mv "$$tmp/image.tar" faucet.oci.tar

# Never feed an uncommitted source tree into a pinned package build.
image-dev:
	docker buildx build --platform "$(PLATFORMS)" --output type=oci,dest=./faucet-dev.oci.tar "$(FORK)"

endif
