# Usage (from infra/):  make init | make plan | make apply
# Loads CLOUDFLARE_API_TOKEN from .env (gitignored) when present.
ifneq (,$(wildcard .env))
include .env
export
endif

.PHONY: init plan apply fmt

init:
	terraform init

plan:
	terraform plan

apply:
	terraform apply

fmt:
	terraform fmt
