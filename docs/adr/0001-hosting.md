# ADR-0001 · Host the static site on Pages and the API on Azure Functions

Accepted for Sprint 1 under sections 2–5 of the Silid specification.

GitHub Pages serves the existing static frontend at https://jminnovator25.github.io/silid-sf2/. Authentication, school access checks and Microsoft Graph operations require a server that can hold secrets. Run that TypeScript API on Azure Functions v4 using Node 22 LTS. Store metadata and audit records in PostgreSQL. OneDrive holds uploaded file bytes.

GitHub Actions verifies pull requests. The deployment workflow scheduled for Task 16 deploys the API from main. PR CI uses a disposable PostgreSQL service and requires no production credentials. JM will select the production PostgreSQL provider and supply the deployment configuration. The current Pages and Azure hostnames remain in use until the custom-domain rollout.
