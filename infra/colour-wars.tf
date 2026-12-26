# Colour Wars (github.com/maxcraig112/colours-wars): the game is static files copied into the Pages site at build
# time; this file covers its multiplayer relay. The relay Worker + Durable Object is deployed by wrangler from the
# deploy workflow (relay/ in that repo). Terraform only gives it its hostname, so the Worker must exist before the
# first apply.

variable "colour_wars_relay_worker" {
  description = "Name of the relay Worker (`name` in relay/wrangler.toml in the colours-wars repo)."
  type        = string
  default     = "colour-wars-relay"
}

variable "colour_wars_relay_hostname" {
  description = "Hostname the game connects to (DEFAULT_RELAY_URL in web/js/connection.js in the colours-wars repo)."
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
