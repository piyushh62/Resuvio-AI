# API Reference

Complete API documentation for Resuvio-AI backend.

## Table of Contents
- [Base URL](#base-url)
- [Authentication](#authentication)
- [Error Handling](#error-handling)
- [Rate Limiting](#rate-limiting)
- [Endpoints](#endpoints)
  - [Authentication](#authentication-endpoints)
  - [Resumes](#resumes)
  - [Resume Builder](#resume-builder)
  - [Job Matching](#job-matching)
  - [Cover Letters](#cover-letters)
  - [Tips](#tips)
  - [Activity](#activity)
  - [Credits](#credits)
  - [Payments](#payments)
- [SDK Examples](#sdk-examples)

## Base URL

| Environment | URL |
|-------------|-----|
| Development | `http://localhost:3001/api` |
| Staging | `https://api-staging.resuvio.ai/api` |
| Production | `https://resuvio-ai.onrender.com/api` |

## Authentication

All protected endpoints require a Firebase ID token in the Authorization header:

```http
Authorization: Bearer <firebase-id-token>
```

### Getting a Token (Frontend)

```typescript
import { getAuth } from 'firebase/auth';

const auth = getAuth();
const user = auth.currentUser;
const token = await user.getIdToken();
// Use token in API calls
```

### Token Verification (Backend)

Tokens are verified using Firebase Admin SDK. The decoded token is attached to `req.user`:

```typescript
req.user = {
  uid: 'user-uid',
  email: 'user@example.com',
  email_verified: true,
  auth_time: 1234567890,
  // ... other claims
};
```

## Error Handling

### Standard Error Response

```json
{
  "success": false,
  "error": "Human-readable error message",
  "code": "ERROR_CODE",
  "details": {}
}
```

### HTTP Status Codes

| Code | Meaning |
|------|---------|
| 200 | Success |
| 201 | Created |
| 400 | Bad Request (validation error) |
| 401 | Unauthorized (missing/invalid token) |
| 403 | Forbidden (insufficient permissions) |
| 404 | Not Found |
| 409 | Conflict (duplicate resource) |
| 422 | Unprocessable Entity (business logic error) |
| 429 | Too Many Requests (rate limited) |
| 500 | Internal Server Error |
| 503 | Service Unavailable |

### Common Error Codes

| Code | Description |
|------|-------------|
| `UNAUTHORIZED` | Missing or invalid authentication token |
| `FORBIDDEN` | Insufficient permissions for resource |
| `NOT_FOUND` | Resource not found |
| `VALIDATION_ERROR` | Request body validation failed |
| `QUOTA_EXCEEDED` | Credit limit reached |
| `FILE_TOO_LARGE` | Uploaded file exceeds size limit |
| `INVALID_FILE_TYPE` | Unsupported file format |
| `AI_SERVICE_ERROR` | Gemini API error |
| `PAYMENT_FAILED` | Payment processing error |

## Rate Limiting

| Request group | Budget per API process |
| --- | --- |
| Signup | 10 per minute per IP |
| Missing or invalid credentials on protected routes | 20 failures per minute per IP |
| Processing routes, including uploads, analysis, matching and PDF rendering | 20 per minute shared across routes per verified Firebase UID |
| General API routes, including tips | 120 per minute per IP |

Read the draft-7 `RateLimit` header and follow `Retry-After` on HTTP 429.
These short-lived counters are independent of monthly usage limits.
The IP groups use Express's client address. Check the proxy configuration before relying on per-IP isolation behind a load balancer.

Only one HTML-to-PDF render runs at once per API process. A competing render returns HTTP 503 with `Retry-After: 5`. Wait before retrying. Failed renders do not consume a download.

Uploaded resume and workspace analyses expose `analysisTimestamp` as an ISO 8601 UTC string, or null when no valid time is available.

---

## Endpoints

### Authentication Endpoints

#### POST /api/auth/signup
Register a new user.

**Request:**
```json
{
  "email": "user@example.com",
  "password": "securePassword123",
  "displayName": "John Doe"
}
```

**Response (201):**
```json
{
  "success": true,
  "data": {
    "uid": "firebase-uid",
    "email": "user@example.com",
    "displayName": "John Doe",
    "emailVerified": false
  },
  "message": "User created. Please verify your email."
}
```

#### Sign in
Use the Firebase client SDK and send its ID token as a Bearer token on protected requests.
There is no server password login route.

---

### Resumes

#### Saved analysis jobs

Choose a new UUID for each intentional analysis. Keep the same key for retries and reloads. The URL key is scoped to the verified Firebase account. All endpoints below require a Bearer token.

1. For a new file, send multipart fields `resumeFile` (PDF or DOCX up to 10 MiB) and `analysisKey` to `POST /api/resumes/upload`. The parsed upload and job are saved together. Repeating the key retrieves the same upload ID. If the upload never reached the server, the browser needs the file again.
2. Send `POST /api/resumes/jobs/:key` with `{"source":{"kind":"upload","id":"…"}}` or `{"source":{"kind":"workspace","id":"…"}}`. For a job that already has a source, the body can be empty. A duplicate request while the first call runs returns 202.
3. Read `GET /api/resumes/jobs/:key` to reopen or poll. States are `uploaded`, `analyzing`, `saving`, `failed`, `cancelled` and `complete`. Only completed jobs expose the result. Retrying a staged result repeats the save without calling Gemini. An abandoned analysis can be retried after three minutes.
4. `DELETE /api/resumes/jobs/:key` cancels uncommitted work. An external inference already in progress may still finish. Its late response cannot consume a credit. If the commit won the race, the response contains the completed analysis.
5. `POST /api/resumes/jobs/:key/copy` creates or reopens a separate Builder review draft. Workspace fields are copied. Uploads retain the extracted text in the summary for manual organization. Suggestions stay outside the printable content.

Firestore stores state under `users/{uid}/analysisJobs/{key}`. Restrict client access to these server-managed records and credits. The server checks ownership and content before committing the analysis, completed job and usage increment in one transaction. Keep the source unchanged during review. Apply a retention policy for job data consistent with account deletion before broad rollout.

#### POST /api/resumes/upload
Upload and parse a resume file (PDF or DOCX).

**Headers:**
```
Content-Type: multipart/form-data
Authorization: Bearer <token>
```

**Body:** Form data with `resume` file field

**Response (201):**
```json
{
  "success": true,
  "data": {
    "resumeId": "resume-abc123",
    "fileName": "john-doe-resume.pdf",
    "fileType": "pdf",
    "fileSize": 245760,
    "extractedText": "JOHN DOE\nSoftware Engineer\n...",
    "createdAt": "2024-01-15T10:30:00Z"
  }
}
```

**Errors:**
- `400` - No file provided
- `413` - File too large (>5MB)
- `415` - Invalid file type (not PDF/DOCX)
- `422` - Failed to parse file

#### GET /api/resumes
List user's uploaded resumes.

**Query Parameters:**
| Param | Type | Default | Description |
|-------|------|---------|-------------|
| page | number | 1 | Page number |
| limit | number | 10 | Items per page (max 50) |
| sortBy | string | createdAt | Sort field |
| sortOrder | string | desc | asc/desc |

**Response (200):**
```json
{
  "success": true,
  "data": [
    {
      "resumeId": "resume-abc123",
      "fileName": "john-doe-resume.pdf",
      "fileType": "pdf",
      "fileSize": 245760,
      "createdAt": "2024-01-15T10:30:00Z",
      "hasAnalysis": true
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

#### GET /api/resumes/:id
Get resume details including extracted text.

**Response (200):**
```json
{
  "success": true,
  "data": {
    "resumeId": "resume-abc123",
    "fileName": "john-doe-resume.pdf",
    "fileType": "pdf",
    "fileSize": 245760,
    "extractedText": "JOHN DOE\nSoftware Engineer\n...",
    "createdAt": "2024-01-15T10:30:00Z",
    "analysis": {
      "analysisId": "analysis-xyz789",
      "score": 85,
      "feedback": "Strong technical background...",
      "suggestions": ["Add more metrics", "Include keywords"],
      "keywords": ["React", "Node.js", "TypeScript"],
      "createdAt": "2024-01-15T11:00:00Z"
    }
  }
}
```

#### POST /api/resumes/:id/analyze
Analyze resume with AI.

**Response (200):**
```json
{
  "success": true,
  "data": {
    "analysisId": "analysis-xyz789",
    "score": 85,
    "feedback": "Strong technical background with good project diversity...",
    "suggestions": [
      "Quantify achievements with metrics",
      "Add more industry-specific keywords",
      "Include leadership experience"
    ],
    "keywords": ["React", "Node.js", "TypeScript", "AWS", "Docker"],
    "sections": {
      "experience": "Good depth, consider adding impact metrics",
      "education": "Complete",
      "skills": "Well-organized, consider grouping by category",
      "projects": "Impressive variety"
    },
    "createdAt": "2024-01-15T11:00:00Z"
  }
}
```

**Errors:**
- `429` - Monthly limit reached or all remaining credits in use
- `404` - Resume not found
- `503` - AI service unavailable

#### DELETE /api/resumes/:id
Delete a resume and its analyses.

**Response (200):**
```json
{
  "success": true,
  "message": "Resume deleted successfully"
}
```

---

### Resume Builder

#### POST /api/builder/draft

Send a Firebase bearer token, a UUID `key` and a `prompt` of 5–10,000 characters. Reuse the key for retries with the same payload. A different payload under the same key returns 409. A successful generation writes one workspace and returns `resumeId`. The Modern template opens with editable fields. Model output is restricted to source spans. Review placement, meaning and omissions before exporting.

For a reviewable summary, include `facts` as an array of up to 100 existing resume lines. The response contains a `suggestion` selected from those lines. Applying or discarding the suggestion is local. Each successful new draft or suggestion uses one AI Assist credit. The server commits the result receipt and usage together. Keep `users/{uid}/builderRequests` and credit records restricted to the backend. Concurrent retries can run inference more than once but commit a single result.

The compact layout command runs locally and cannot guarantee a single page. Export accepts `paper` set to `A4` (default) or `Letter`. DOCX preserves section content and order using Word paragraphs.

#### POST /api/builder/workspace
Create or update a resume workspace (draft).

**Request:**
```json
{
  "title": "Senior Software Engineer Resume",
  "template": "modern",
  "data": {
    "personalInfo": {
      "fullName": "John Doe",
      "email": "john@example.com",
      "phone": "+1-555-0123",
      "location": "San Francisco, CA",
      "linkedin": "linkedin.com/in/johndoe",
      "github": "github.com/johndoe",
      "website": "johndoe.dev"
    },
    "summary": "Experienced software engineer...",
    "experience": [
      {
        "id": "exp-1",
        "company": "Tech Corp",
        "position": "Senior Software Engineer",
        "location": "San Francisco, CA",
        "startDate": "2022-01",
        "endDate": "present",
        "current": true,
        "description": "Led team of 5 engineers...",
        "achievements": [
          "Improved API performance by 40%",
          "Mentored 3 junior developers"
        ]
      }
    ],
    "education": [
      {
        "id": "edu-1",
        "institution": "Stanford University",
        "degree": "Master of Science",
        "field": "Computer Science",
        "location": "Stanford, CA",
        "startDate": "2018-09",
        "endDate": "2020-06"
      }
    ],
    "skills": [
      { "category": "Frontend", "items": ["React", "TypeScript", "Next.js"] },
      { "category": "Backend", "items": ["Node.js", "Python", "PostgreSQL"] }
    ],
    "projects": [],
    "certifications": [],
    "languages": []
  }
}
```

**Response (201):**
```json
{
  "success": true,
  "data": {
    "workspaceId": "workspace-abc123",
    "title": "Senior Software Engineer Resume",
    "template": "modern",
    "isDraft": true,
    "createdAt": "2024-01-15T12:00:00Z",
    "updatedAt": "2024-01-15T12:00:00Z"
  }
}
```

#### GET /api/builder/workspaces
List user's resume workspaces.

**Response (200):**
```json
{
  "success": true,
  "data": [
    {
      "workspaceId": "workspace-abc123",
      "title": "Senior Software Engineer Resume",
      "template": "modern",
      "isDraft": true,
      "updatedAt": "2024-01-15T12:00:00Z"
    }
  ]
}
```

#### GET /api/builder/workspace/:id
Get a specific workspace.

**Response (200):**
```json
{
  "success": true,
  "data": {
    "workspaceId": "workspace-abc123",
    "title": "Senior Software Engineer Resume",
    "template": "modern",
    "data": { ... },
    "isDraft": true,
    "createdAt": "2024-01-15T12:00:00Z",
    "updatedAt": "2024-01-15T14:30:00Z"
  }
}
```

#### DELETE /api/builder/workspace/:id
Delete a workspace.

**Response (200):**
```json
{
  "success": true,
  "message": "Workspace deleted"
}
```

#### POST /api/builder/workspace/:id/duplicate
Duplicate a workspace.

**Response (201):**
```json
{
  "success": true,
  "data": {
    "workspaceId": "workspace-def456",
    "title": "Senior Software Engineer Resume (Copy)",
    "template": "modern",
    "isDraft": true,
    "createdAt": "2024-01-15T15:00:00Z"
  }
}
```

#### POST /api/builder/generate
Generate a complete resume from scratch using AI.

**Request:**
```json
{
  "targetRole": "Senior Frontend Engineer",
  "experienceLevel": "senior",
  "skills": ["React", "TypeScript", "Next.js", "GraphQL"],
  "preferences": {
    "template": "modern",
    "tone": "professional"
  }
}
```

**Response (200):**
```json
{
  "success": true,
  "data": {
    "workspaceId": "workspace-new789",
    "title": "Senior Frontend Engineer Resume",
    "template": "modern",
    "data": { ... }
  }
}
```

#### POST /api/builder/assist
Get AI assistance for a specific section.

**Request:**
```json
{
  "section": "experience",
  "context": {
    "currentContent": "Worked on React projects",
    "targetRole": "Senior Frontend Engineer"
  },
  "instruction": "Make this more impactful with metrics"
}
```

**Response (200):**
```json
{
  "success": true,
  "data": {
    "suggestion": "Led development of 3 React applications serving 100K+ users, improving load times by 40% through code splitting and lazy loading"
  }
}
```

#### POST /api/builder/parse-upload
Parse an uploaded resume and populate builder fields.

**Headers:**
```
Content-Type: multipart/form-data
Authorization: Bearer <token>
```

**Body:** Form data with `resume` file field

**Response (200):**
```json
{
  "success": true,
  "data": {
    "workspaceId": "workspace-parsed123",
    "title": "Parsed Resume - John Doe",
    "template": "modern",
    "data": { ... }
  }
}
```

#### GET /api/builder/download/:id
Download resume as PDF.

**Response:** Binary PDF file with `Content-Type: application/pdf`

**Headers:**
```
Content-Disposition: attachment; filename="resume-john-doe.pdf"
```

#### GET /api/builder/generated
List generated (non-draft) resumes.

**Response (200):**
```json
{
  "success": true,
  "data": [
    {
      "workspaceId": "workspace-final123",
      "title": "Senior Software Engineer Resume",
      "template": "modern",
      "pdfUrl": "https://storage.googleapis.com/.../resume.pdf",
      "createdAt": "2024-01-15T12:00:00Z"
    }
  ]
}
```

---

### Job Matching

#### POST /api/match/resume-job
Match a resume against a job description.

**Request:**
```json
{
  "resumeId": "resume-abc123",
  "jobDescription": "We are looking for a Senior Frontend Engineer with 5+ years of React experience...",
  "jobTitle": "Senior Frontend Engineer",
  "company": "Tech Corp"
}
```

**Response (200):**
```json
{
  "success": true,
  "data": {
    "matchId": "match-xyz789",
    "matchScore": 78,
    "summary": "Strong match for Senior Frontend Engineer role...",
    "strengths": [
      "5+ years React experience",
      "TypeScript expertise",
      "Performance optimization experience"
    ],
    "gaps": [
      "No GraphQL experience mentioned",
      "Limited team leadership examples"
    ],
    "recommendations": [
      "Add GraphQL projects to resume",
      "Highlight mentoring experience",
      "Include specific performance metrics"
    ],
    "keywordMatch": {
      "matched": ["React", "TypeScript", "JavaScript", "CSS", "REST API"],
      "missing": ["GraphQL", "Next.js", "Team Lead", "Mentoring"]
    },
    "atsScore": 82,
    "createdAt": "2024-01-15T16:00:00Z"
  }
}
```

---

### Cover Letters

#### POST /api/cover-letter/generate
Generate a cover letter for a job application.

**Request:**
```json
{
  "resumeId": "resume-abc123",
  "jobDescription": "We are looking for a Senior Frontend Engineer...",
  "jobTitle": "Senior Frontend Engineer",
  "company": "Tech Corp",
  "hiringManager": "Jane Smith",
  "tone": "professional",
  "length": "medium"
}
```

**Response (200):**
```json
{
  "success": true,
  "data": {
    "letterId": "letter-abc123",
    "content": "Dear Jane Smith,\n\nI am writing to express my interest in the Senior Frontend Engineer position at Tech Corp...",
    "jobTitle": "Senior Frontend Engineer",
    "company": "Tech Corp",
    "createdAt": "2024-01-15T16:30:00Z"
  }
}
```

#### GET /api/cover-letter/history
List user's generated cover letters.

**Response (200):**
```json
{
  "success": true,
  "data": [
    {
      "letterId": "letter-abc123",
      "jobTitle": "Senior Frontend Engineer",
      "company": "Tech Corp",
      "createdAt": "2024-01-15T16:30:00Z"
    }
  ]
}
```

---

### Tips

#### GET /api/tips
Get resume writing tips (public endpoint, no auth required).

**Query Parameters:**
| Param | Type | Description |
|-------|------|-------------|
| category | string | Filter by category (general, formatting, content, ats) |

**Response (200):**
```json
{
  "success": true,
  "data": [
    {
      "id": "tip-1",
      "title": "Quantify Your Achievements",
      "category": "content",
      "content": "Use numbers and metrics to demonstrate impact...",
      "tags": ["achievements", "metrics", "impact"]
    },
    {
      "id": "tip-2",
      "title": "Optimize for ATS",
      "category": "ats",
      "content": "Include relevant keywords from the job description...",
      "tags": ["ats", "keywords", "optimization"]
    }
  ]
}
```

---

### Activity

#### GET /api/activity/recent
Get user's recent activity.

**Query Parameters:**
| Param | Type | Default | Description |
|-------|------|---------|-------------|
| limit | number | 20 | Number of activities |
| type | string | - | Filter by type |

**Response (200):**
```json
{
  "success": true,
  "data": [
    {
      "activityId": "act-1",
      "type": "resume_analysis",
      "description": "Analyzed resume 'john-doe-resume.pdf'",
      "metadata": {
        "resumeId": "resume-abc123",
        "score": 85
      },
      "createdAt": "2024-01-15T11:00:00Z"
    },
    {
      "activityId": "act-2",
      "type": "builder_save",
      "description": "Saved resume 'Senior Software Engineer Resume'",
      "metadata": {
        "workspaceId": "workspace-abc123"
      },
      "createdAt": "2024-01-15T12:00:00Z"
    }
  ]
}
```

---

### Credits

Each successful operation counts once against its feature. Routes below are relative to `/api`.

| Feature | Routes | Seeker | Hustler | Closer |
| --- | --- | ---: | ---: | ---: |
| resumeAnalysis | POST /resumes/jobs/:key, /resumes/:resumeId/analyze and /builder/workspace/:resumeId/analyze | 3 | Unlimited | Unlimited |
| jobMatch | POST /match/resume-job | 3 | 20 | Unlimited |
| coverLetter | POST /cover-letter/generate | 2 | 10 | Unlimited |
| aiAssist | POST /builder/assist and /builder/generate | 5 | 50 | Unlimited |
| pdfDownload | POST /builder/export with format pdf and GET /builder/download/:generatedResumeId | 3 | Unlimited | Unlimited |

DOCX exports, editing, saving, parsing and the local keyword comparison do not use these allowances. The current plan applies immediately. Usage resets at midnight UTC on the first day of each month.

Requests reserve a slot before work starts. A completed 2xx response consumes the slot. Errors and interrupted responses release it. The next request ignores abandoned reservations after 15 minutes. HTTP 429 returns `message`, `feature`, `used`, `pending`, `limit`, `plan` and `upgradeUrl`. If pending work occupies the last slot, wait for completion before retrying.

#### GET /api/credits/usage

Requires authentication. The response contains the current `plan` and a `usage` object keyed by feature. Each entry includes `used`, `limit`, `remaining` and `label`. Usage reflects completed operations once their Firestore transactions settle.

#### GET /api/credits/limits

Public. The response contains `limits` keyed by plan, then feature. Each feature has a numeric `limit` and display `label`. A limit of 999 represents unlimited use. Ignore the numeric remaining count for unlimited features.

---

### Payments

Use a Firebase bearer token on all three endpoints. The backend reads `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Configure automatic capture in Razorpay before accepting payments. Purchases grant one month of access with no automatic renewal.

#### POST /api/payments/create-order

Send `{"plan":"hustler"}` or `{"plan":"closer"}`. The server sets INR 7900 or 17900 paise respectively. The response contains `orderId`, `amount`, `currency`, `plan`, `planName` and `keyId`. Only the public key ID belongs in Checkout.

#### POST /api/payments/verify

Forward the Checkout fields `razorpay_order_id`, `razorpay_payment_id` and `razorpay_signature`. The server verifies the signature and ownership and fetches the payment from Razorpay. Activation requires matching IDs, currency and amount, captured status and no refund. A successful response includes the plan and message. Repeating the same verified callback does not extend the plan.

A pending capture returns HTTP 409 and a provider lookup failure returns HTTP 503 with code `VERIFY_RETRY`. Retry the original verification using the same checkout response. Do not submit a second payment. Keep the pricing page open during verification. There is no background webhook reconciliation.

#### GET /api/payments/status

Returns `plan`, `planName`, `subscribedAt` and `expiresAt`. Expired access falls back to Seeker.

#### Service checks

Run **Payment service checks** from GitHub Actions on main. By default it checks backend availability, plan limits, CORS and rejection of anonymous requests. For the optional sandbox step, configure matching Actions secrets `RAZORPAY_TEST_KEY_ID` and `RAZORPAY_TEST_KEY_SECRET`. Only test keys are accepted. This creates and fetches one unpaid ₹79 test order. It does not simulate capture or access customer data.

For full checkout testing, use a separate staging Firebase project and backend with Razorpay test credentials. Verify the free plan before checkout, complete a test payment, then confirm capture and the plan expiry. Repeat verification to confirm expiry stays unchanged.

---

## SDK Examples

### JavaScript/TypeScript (Frontend)

```typescript
// lib/api.ts
import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL + '/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('firebaseIdToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Resume upload
export const uploadResume = (file: File) => {
  const formData = new FormData();
  formData.append('resume', file);
  return api.post('/resumes/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
};

// Resume analysis
export const analyzeResume = (resumeId: string) =>
  api.post(`/resumes/${resumeId}/analyze`);

// Job matching
export const matchResumeJob = (data: {
  resumeId: string;
  jobDescription: string;
  jobTitle: string;
  company: string;
}) => api.post('/match/resume-job', data);

// Cover letter
export const generateCoverLetter = (data: {
  resumeId: string;
  jobDescription: string;
  jobTitle: string;
  company: string;
}) => api.post('/cover-letter/generate', data);
```

### Python (Backend Integration)

```python
import requests
import firebase_admin
from firebase_admin import auth

class ResuvioClient:
    def __init__(self, base_url: str, firebase_token: str):
        self.base_url = base_url.rstrip('/') + '/api'
        self.headers = {
            'Authorization': f'Bearer {firebase_token}',
            'Content-Type': 'application/json'
        }
    
    def upload_resume(self, file_path: str):
        with open(file_path, 'rb') as f:
            files = {'resume': f}
            headers = {'Authorization': self.headers['Authorization']}
            return requests.post(
                f'{self.base_url}/resumes/upload',
                files=files,
                headers=headers
            ).json()
    
    def analyze_resume(self, resume_id: str):
        return requests.post(
            f'{self.base_url}/resumes/{resume_id}/analyze',
            headers=self.headers
        ).json()
    
    def match_job(self, resume_id: str, job_description: str, job_title: str, company: str):
        return requests.post(
            f'{self.base_url}/match/resume-job',
            headers=self.headers,
            json={
                'resumeId': resume_id,
                'jobDescription': job_description,
                'jobTitle': job_title,
                'company': company
            }
        ).json()

# Usage
# Get Firebase ID token from your auth flow
firebase_token = "your-firebase-id-token"
client = ResuvioClient("https://resuvio-ai.onrender.com", firebase_token)

result = client.upload_resume("resume.pdf")
analysis = client.analyze_resume(result['data']['resumeId'])
```

### cURL Examples

```bash
# Upload resume
curl -X POST https://resuvio-ai.onrender.com/api/resumes/upload \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -F "resume=@resume.pdf"

# Analyze resume
curl -X POST https://resuvio-ai.onrender.com/api/resumes/RESUME_ID/analyze \
  -H "Authorization: Bearer YOUR_TOKEN"

# Match job
curl -X POST https://resuvio-ai.onrender.com/api/match/resume-job \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "resumeId": "RESUME_ID",
    "jobDescription": "Job description here...",
    "jobTitle": "Senior Engineer",
    "company": "Tech Corp"
  }'

# Get credits
curl -X GET https://resuvio-ai.onrender.com/api/credits/usage \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## Changelog

| Version | Date | Changes |
|---------|------|---------|
| 1.0 | 2024-01-15 | Initial API release |
| 1.1 | 2024-02-01 | Added builder assist endpoint |
| 1.2 | 2024-03-01 | Added resume parsing endpoint |

---

*For questions about the API, see [SUPPORT.md](../SUPPORT.md) or open a [GitHub Discussion](https://github.com/piyushh62/Resuvio-AI/discussions).*