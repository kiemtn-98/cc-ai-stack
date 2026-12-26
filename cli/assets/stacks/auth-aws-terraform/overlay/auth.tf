# What sign-in adds. The key that signs the access tokens is generated for the duration of the run and handed to a
# write-only attribute: like the database password, it is never stored in the state or the plan.
variable "jwt_secret_version" {
  description = "Raise it to rotate JWT_SECRET, then deploy: the api reads the new value when its tasks start."
  type        = number
  default     = 1
}

variable "auth_registration" {
  description = "\"closed\" refuses new accounts. Empty: anyone can create one."
  type        = string
  default     = ""

  validation {
    condition     = contains(["", "closed"], var.auth_registration)
    error_message = "auth_registration is empty or \"closed\"."
  }
}

ephemeral "random_password" "jwt" {
  length  = 64
  special = false
}

resource "aws_secretsmanager_secret" "jwt" {
  name                    = "${var.name}/${var.environment}/jwt-secret"
  recovery_window_in_days = local.protected ? 7 : 0
}

resource "aws_secretsmanager_secret_version" "jwt" {
  secret_id                = aws_secretsmanager_secret.jwt.id
  secret_string_wo         = ephemeral.random_password.jwt.result
  secret_string_wo_version = var.jwt_secret_version
}
