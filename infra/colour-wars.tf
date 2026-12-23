# Colour Wars (apps/colour-wars): the game itself is static files in the Pages site; this file covers its
# multiplayer relay. The relay Worker + Durable Object is deployed by wrangler from the deploy workflow
# (apps/colour-wars/relay). Terraform only gives it its hostname, so the Worker must exist before the first apply.

variable "colour_wars_relay_worker" {
  description = "Name of the relay Worker (`name` in apps/colour-wars/relay/wrangler.toml)."
  type        = string
  default     = "colour-wars-relay"
}

variable "colour_wars_relay_hostname" {
  description = "Hostname the game connects to (DEFAULT_RELAY_URL in apps/colour-wars/game/colour_wars/net/connection.py)."
  type        = string
  default     = "colour-wars-relay.maxcraig.me"
}

# A Workers custom domain creates its own proxied DNS record and certificate.
resource "cloudflare_workers_custom_domain" "colour_wars_relay" {
  account_id = var.account_id
  zone_id    = var.zone_id
  hostname   = var.colour_wars_relay_hostname
  service    = var.colour_wars_relay_worker
}
