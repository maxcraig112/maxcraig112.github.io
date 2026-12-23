variable "account_id" {
  description = "Cloudflare account ID."
  type        = string
  default     = "5f837bf254917f93e8e5a6d41b2ce32e"
}

variable "zone_id" {
  description = "Zone ID of maxcraig.me."
  type        = string
  default     = "9f6b8678ef6d32132bcc0e95ce591a78"
}

variable "project_name" {
  description = "Cloudflare Pages project. Deployments are uploaded by the deploy workflow, not Terraform."
  type        = string
  default     = "website"
}

variable "apex_domain" {
  type    = string
  default = "maxcraig.me"
}
