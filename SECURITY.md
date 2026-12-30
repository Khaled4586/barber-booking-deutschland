# Security Policy – Barber Booking Deutschland

## Supported Versions

Security fixes are developed for the latest code on the default branch (`main`). Older releases and deployments may not receive security fixes. Users should upgrade to the latest supported release once a fix is available.

## Reporting a Vulnerability

Please report suspected security vulnerabilities privately. **Do not** publish exploit details, personal data, credentials, tokens, or proof-of-concept code in public GitHub Issues, Pull Requests, or discussions.

Use GitHub's **Private vulnerability reporting** feature from the repository's **Security** tab. If that feature is not enabled, contact the repository maintainer privately through GitHub before sharing technical details. Do not include real customer data in a report.

A useful report includes:
- A concise description and potential impact.
- The affected page, endpoint, component, or version.
- Reproduction steps using a test account and non-production data.
- Any suggested mitigation, if known.

Please do not access, alter, download, or disclose data belonging to other users. Stop testing if you encounter real personal data or affect service availability.

## Triage and Response

Reports will be reviewed on a best-effort basis. The following are **target response goals, not guarantees**:

- Initial acknowledgement: within 3 business days.
- Initial severity assessment and triage: within 7 business days.
- Status update: at least every 14 days while the issue remains active.

Fix timing depends on severity, reproducibility, technical complexity, and deployment risk. The maintainer may request reasonable clarification and will coordinate disclosure with the reporter.

## Severity Guidance

- **Critical:** A remotely exploitable issue likely to cause widespread compromise, authentication bypass, or exposure of highly sensitive data.
- **High:** Significant unauthorized access, privilege escalation, or material exposure or alteration of customer, barber, or booking data.
- **Medium:** Exploitation requires meaningful conditions or has limited impact, but still affects confidentiality, integrity, or availability.
- **Low:** Limited security impact or hardening issue with no demonstrated material compromise.

Severity is assessed using the actual impact and exploitability, not the label supplied in a report.

## Security Areas

The project security review covers, among other areas:
- Customer, barber, and shop-owner personal information.
- Authentication, authorization, account recovery, sessions, and access tokens.
- Shop and role isolation; database permissions and Row Level Security (RLS).
- Booking integrity, authorization, and prevention of double-booking.
- Input validation and common web risks such as SQL injection, XSS, and CSRF.
- Secrets management, dependency vulnerabilities, logging, and incident response.

This list describes review priorities. It does not claim that every listed control is already implemented or independently verified.

## Coordinated Disclosure

Please allow the maintainer a reasonable opportunity to investigate, prepare a fix, and notify affected users where appropriate before public disclosure. We will work with reporters in good faith toward a coordinated disclosure date.

Thank you for helping protect Barber Booking Deutschland.
