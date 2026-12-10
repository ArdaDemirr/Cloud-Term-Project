# ---------------------------------------------------------
# Private S3 Bucket (ROMs & Cloud Save States)
# ---------------------------------------------------------
resource "aws_s3_bucket" "vault" {
  bucket        = var.vault_bucket_name
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "vault" {
  bucket                  = aws_s3_bucket.vault.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "vault" {
  bucket = aws_s3_bucket.vault.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_cors_configuration" "vault" {
  bucket = aws_s3_bucket.vault.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["GET", "PUT", "HEAD"]
    allowed_origins = var.allowed_origins
    expose_headers  = ["ETag"]
    max_age_seconds = 3000
  }
}

# ---------------------------------------------------------
# AWS Secrets Manager (Lambda -> GCP Cloud Run Callback)
# ---------------------------------------------------------
resource "random_password" "webhook_secret" {
  length  = 32
  special = false
}

resource "aws_secretsmanager_secret" "lambda_callback" {
  name                    = "cloud-retro-arcade/lambda-callback"
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "lambda_callback" {
  secret_id = aws_secretsmanager_secret.lambda_callback.id
  secret_string = jsonencode({
    callback_url   = var.callback_url
    webhook_secret = random_password.webhook_secret.result
  })
}

# ---------------------------------------------------------
# AWS Lambda (Event-Driven ROM Header & SHA-256 Processor)
# ---------------------------------------------------------
data "archive_file" "rom_processor_zip" {
  type        = "zip"
  source_file = "${path.module}/../../lambda/rom_processor/handler.py"
  output_path = "${path.module}/.terraform/rom_processor.zip"
}

resource "aws_iam_role" "lambda_exec" {
  name = "cloud-retro-arcade-lambda-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "lambda.amazonaws.com" }
        Action    = "sts:AssumeRole"
      }
    ]
  })
}

resource "aws_iam_role_policy" "lambda_permissions" {
  name = "cloud-retro-arcade-lambda-policy"
  role = aws_iam_role.lambda_exec.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "arn:aws:logs:*:*:*"
      },
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject"]
        Resource = "${aws_s3_bucket.vault.arn}/roms/*"
      },
      {
        Effect   = "Allow"
        Action   = ["secretsmanager:GetSecretValue"]
        Resource = aws_secretsmanager_secret.lambda_callback.arn
      }
    ]
  })
}

resource "aws_cloudwatch_log_group" "lambda_logs" {
  name              = "/aws/lambda/cloud-retro-arcade-rom-processor"
  retention_in_days = 7
}

resource "aws_lambda_function" "rom_processor" {
  function_name    = "cloud-retro-arcade-rom-processor"
  role             = aws_iam_role.lambda_exec.arn
  runtime          = "python3.12"
  handler          = "handler.lambda_handler"
  filename         = data.archive_file.rom_processor_zip.output_path
  source_code_hash = data.archive_file.rom_processor_zip.output_base64sha256
  memory_size      = 256
  timeout          = 30

  environment {
    variables = {
      SECRET_ARN = aws_secretsmanager_secret.lambda_callback.arn
    }
  }

  depends_on = [aws_cloudwatch_log_group.lambda_logs]
}

resource "aws_lambda_permission" "allow_s3" {
  statement_id  = "AllowExecutionFromS3"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.rom_processor.function_name
  principal     = "s3.amazonaws.com"
  source_arn    = aws_s3_bucket.vault.arn
}

resource "aws_s3_bucket_notification" "rom_upload" {
  bucket = aws_s3_bucket.vault.id

  lambda_function {
    lambda_function_arn = aws_lambda_function.rom_processor.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "roms/"
  }

  depends_on = [aws_lambda_permission.allow_s3]
}

# ---------------------------------------------------------
# Least-Privilege IAM Credentials for GCP Cloud Run S3 Signer
# ---------------------------------------------------------
resource "aws_iam_user" "s3_signer" {
  name = "cloud-retro-arcade-s3-signer"
}

resource "aws_iam_user_policy" "s3_signer" {
  name = "cloud-retro-arcade-s3-signer-policy"
  user = aws_iam_user.s3_signer.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject"
        ]
        Resource = "${aws_s3_bucket.vault.arn}/*"
      }
    ]
  })
}

resource "aws_iam_access_key" "s3_signer" {
  user = aws_iam_user.s3_signer.name
}

# ---------------------------------------------------------
# GitHub Actions OIDC Provider & Deploy Role
# ---------------------------------------------------------
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
  thumbprint_list = [
    "6938fd4d98bab03faadb97b34396831e3780aea1",
    "1c58a3a8518e8759bf075b76b750d4f2df264fcd",
  ]
}

resource "aws_iam_role" "github_actions" {
  name = "github-actions-cloud-retro-arcade"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Federated = aws_iam_openid_connect_provider.github.arn
        }
        Action = "sts:AssumeRoleWithWebIdentity"
        Condition = {
          StringEquals = {
            "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          }
          StringLike = {
            "token.actions.githubusercontent.com:sub" = [
              "repo:${var.github_repo}:*",
              "repo:ArdaDemirr@179485704/Cloud-Term-Project@1487452809:*",
            ]
          }
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "github_actions_admin" {
  role       = aws_iam_role.github_actions.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}
