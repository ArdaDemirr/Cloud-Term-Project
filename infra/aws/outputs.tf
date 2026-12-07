output "vault_bucket_name" {
  value = aws_s3_bucket.vault.id
}

output "lambda_function_name" {
  value = aws_lambda_function.rom_processor.function_name
}

output "s3_signer_access_key_id" {
  value     = aws_iam_access_key.s3_signer.id
  sensitive = true
}

output "s3_signer_secret_access_key" {
  value     = aws_iam_access_key.s3_signer.secret
  sensitive = true
}

output "webhook_shared_secret" {
  value     = random_password.webhook_secret.result
  sensitive = true
}

output "github_actions_role_arn" {
  value = aws_iam_role.github_actions.arn
}
