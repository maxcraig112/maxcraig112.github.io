# Pages project settings only. This is a Direct Upload project (no Git
# connection): deployments are pushed by the deploy workflow, and Terraform
# does not create or manage them.
resource "cloudflare_pages_project" "website" {
  account_id        = var.account_id
  name              = var.project_name
  production_branch = "HEAD"

  deployment_configs = {
    production = {
      compatibility_date                   = "2026-05-25"
      always_use_latest_compatibility_date = false
      fail_open                            = true
      build_image_major_version            = 3
    }
    preview = {
      compatibility_date                   = "2026-05-25"
      always_use_latest_compatibility_date = false
      fail_open                            = true
      build_image_major_version            = 3
    }
  }
}

locals {
  site_domains = {
    apex = var.apex_domain
    www  = "www.${var.apex_domain}"
  }
}

resource "cloudflare_pages_domain" "website" {
  for_each = local.site_domains

  account_id   = var.account_id
  project_name = cloudflare_pages_project.website.name
  name         = each.value
}

# Pages custom domains don't create their own DNS records.
resource "cloudflare_dns_record" "apex" {
  zone_id = var.zone_id
  name    = var.apex_domain
  type    = "CNAME"
  content = cloudflare_pages_project.website.subdomain # website-8nn.pages.dev
  proxied = true
  ttl     = 1
}

resource "cloudflare_dns_record" "www" {
  zone_id = var.zone_id
  name    = "www.${var.apex_domain}"
  type    = "CNAME"
  content = var.apex_domain
  proxied = true
  ttl     = 1
}
