ARCHES := x86 arm
PLATFORMS ?= linux/amd64,linux/arm64
FORK ?= ../rbitcoin-space
FORK_REVISION := 991f3f3b3494ba0a2fd8b82c6f7da7703a9a1f1d

include node_modules/@start9labs/start-sdk/s9pk.mk

# Build only the pinned source. Keep the last complete archive if a build fails.
.PHONY: image image-dev
image:
	@set -e; context=$$(mktemp); trap 'rm -f "$$context" faucet.oci.tar.new' EXIT; \
		git -C "$(FORK)" archive --format=tar "$(FORK_REVISION)" > "$$context"; \
		docker buildx build --platform "$(PLATFORMS)" --build-arg SOURCE_REVISION="$(FORK_REVISION)" \
			--output type=oci,dest=./faucet.oci.tar.new - < "$$context"; \
		mv faucet.oci.tar.new faucet.oci.tar

image-dev:
	docker buildx build --platform "$(PLATFORMS)" --output type=oci,dest=./faucet.oci.tar.new "$(FORK)"
	mv faucet.oci.tar.new faucet.oci.tar
