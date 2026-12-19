# Andaaz Se

Record your dadi cooking gajar ka halwa. **Andaaz Se** turns her running commentary into a structured recipe a first-timer can follow—and stays honest about every *"thoda sa"* instead of inventing numbers.

## Architecture

- **Frontend:** React + Vite on AWS Amplify Hosting (`frontend/`)
- **Backend:** Single AWS Lambda function (`backend/lambda_function.py`, Python 3.12) exposed via Lambda Function URL
- **AWS Services:** S3, Amazon Transcribe, Amazon Bedrock (Amazon Nova), Amazon Polly, DynamoDB, IAM, CloudWatch

## Repo Structure

```text
andaaz-se/
  README.md
  project.md
  phases.md
  backend/
    lambda_function.py      # Single-file Lambda API (stdlib + boto3)
    sample_recipe.json      # Seed data for the sample recipe
    seed_sample.py          # Script to seed sample-halwa into DynamoDB
    policy.json             # IAM inline policy template for the Lambda role
  frontend/
    src/
      pages/
      components/
  docs/
```

## Setup

See [phases.md](phases.md) for step-by-step AWS setup, deployment, and testing instructions.
