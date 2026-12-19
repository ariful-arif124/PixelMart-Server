
# PixelMart - Backend API

PixelMart Server is the backend of a full-stack digital product marketplace. It provides REST API services for authentication, product management, seller applications, order processing, secure payments, digital file storage, AI recommendations and administrative operations.

## Live Links

- Live API: https://pixelmart-server-lcpo.onrender.com
- Health Check: https://pixelmart-server-lcpo.onrender.com/api/health
- Live Website: https://pixel-mart-client-amber.vercel.app
- Server Repository: https://github.com/ariful-arif124/PixelMart-Server
- Client Repository: https://github.com/ariful-arif124/PixelMart-Client

## Key Features

### Authentication and Authorization

- Better Auth authentication
- Google OAuth integration
- Email and password authentication
- JWT-based API authorization
- Buyer, seller and admin roles
- Protected API endpoints
- Ownership and permission verification

### Product Management

- Digital product creation and modification
- Product approval and moderation
- Product search and filtering
- Sorting and pagination
- Creator profiles
- Product comparison and wishlist functionality
- Verified-purchaser reviews

### Seller Management

- Seller application submission
- Administrative seller approval
- Seller product management
- Sales and earnings tracking
- Platform commission calculation

### Payment and Order Management

- Stripe Checkout integration
- Payment verification
- Order and transaction management
- Purchase history
- Secure post-purchase digital downloads
- Seller earnings and commission reporting

### Digital File Storage

- MongoDB GridFS storage for production digital files
- Private digital file management
- Authorized file downloads
- Multipart file upload handling using Multer
- Local and Amazon S3 storage support

### Artificial Intelligence

- Google Gemini integration
- AI-powered product recommendations
- User preference-based product discovery

### Administration

- User and seller management
- Seller application moderation
- Product approval and moderation
- Order and payment monitoring
- Dashboard statistics and reporting

## Technology Stack

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Express 5 | REST API framework |
| TypeScript 5 | Type-safe development |
| MongoDB | NoSQL database |
| MongoDB GridFS | Digital file storage |
| Better Auth | Authentication |
| JOSE | JWT verification |
| Stripe | Payment processing |
| Google Gemini | AI recommendations |
| Multer | File uploads |
| Zod | Request validation |
| Helmet | HTTP security headers |
| CORS | Cross-origin configuration |
| Express Rate Limit | Request rate limiting |
| AWS SDK | Optional S3 storage integration |
| dotenv | Environment configuration |
| tsx | TypeScript development runtime |

## Local Installation

### Prerequisites

- Node.js 22 or later
- npm
- Git
- MongoDB database or MongoDB Atlas account
- Stripe test account
- Google OAuth credentials for social login
- Google Gemini API key for AI recommendations

### Clone the Repository

```bash
git clone https://github.com/ariful-arif124/PixelMart-Server.git
cd PixelMart-Server
```

### Install Dependencies

```bash
npm ci
```

### Environment Variables

Create a `.env` file in the server root.

Configure the following variables according to your database, authentication, payment and storage settings. The values below are examples or placeholders.

```env
PORT=5000
MONGODB_URI=your_mongodb_connection_string
MONGODB_DB=pixelmart

BETTER_AUTH_SECRET=your_secure_random_secret
BETTER_AUTH_URL=http://localhost:3000
CLIENT_URL=http://localhost:3000

GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret

STRIPE_SECRET_KEY=your_stripe_test_secret_key
STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret

GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=your_supported_gemini_model

ADMIN_EMAIL=your_admin_email
ADMIN_PASSWORD=your_secure_admin_password

DEMO_SELLER_EMAIL=your_demo_seller_email
DEMO_SELLER_PASSWORD=your_demo_seller_password
```

Configure the supported storage driver using `STORAGE_DRIVER`. Additional storage configuration may include:

- PRIVATE_STORAGE_DIR
- AWS_REGION
- AWS_BUCKET
- AWS_ACCESS_KEY_ID
- AWS_SECRET_ACCESS_KEY

Configure `INTERNAL_API_URL` if required by your environment.

Never commit actual environment files, passwords or API secrets to GitHub.

### Start Development Server

```bash
npm run dev
```

The API runs locally at http://localhost:5000 using the example configuration.

### Create Administrator

```bash
npm run admin
```

Configure the administrator credentials before running this command.

### Seed Sample Products

```bash
npm run seed
```

Optional demonstration data:

```bash
npm run seed -- --demo
```

The project includes 15 original editable HTML resources with promotional covers. Sample data does not fabricate paid orders, sales, ratings or reviews.

Run seed commands only against the intended database.

## Available Commands

| Command | Description |
|---|---|
| npm run dev | Start development server |
| npm run build | Compile TypeScript |
| npm start | Start production server |
| npm test | Run backend tests |
| npm run admin | Create administrator |
| npm run seed | Seed sample products |
| npm run seed -- --demo | Install demonstration data |
| npm run migrate:storage | Run storage migration |

## Application Architecture

```text
Next.js Client
      |
Next.js API Proxy
      |
Express REST API
      |
Authentication and Authorization
      |
Application Services
      |
MongoDB Atlas and GridFS
```

The backend also integrates with Stripe for payments and Google Gemini for AI recommendations.

## Security

- JWT authentication and verification
- Role-based access control
- Product ownership verification
- Request validation using Zod
- HTTP security headers using Helmet
- CORS configuration
- API rate limiting
- Server-side payment verification
- Private and authorized digital downloads
- Environment-based secret management


## JWT Verification and Role-Based Authorization

PixelMart uses Better Auth with the MongoDB adapter for authentication and the Better Auth JWT plugin for API authorization.

The authentication flow works as follows:

1. Better Auth authenticates the user and creates a session.
2. The JWT plugin issues a token with a 15-minute expiration time.
3. The frontend sends the JWT through the Authorization Bearer header.
4. The Express verifyToken middleware verifies the token signature using JOSE and the Better Auth JWKS endpoint.
5. The middleware validates the token issuer, audience and expiration.
6. The active Better Auth session is checked against the authenticated token subject.
7. The current user record is retrieved from MongoDB to verify account status and permissions.
8. Blocked accounts are denied access to protected API endpoints.
9. Role-specific middleware verifies whether the authenticated user has the required permissions.

### Authorization Middleware

| Middleware | Purpose |
|---|---|
| verifyToken | Verify JWT and active authentication session |
| verifyAdmin | Restrict access to administrators |
| verifySeller | Restrict access to sellers |
| verifyBuyer | Restrict access to buyers |

Missing, invalid and expired authentication credentials return HTTP 401. Blocked accounts and insufficient role permissions return HTTP 403.

New user accounts receive the Buyer role by default. Role and blocked status cannot be assigned through public registration inputs.

Administrative account management also includes safeguards against self-demotion and blocking or demoting the last active administrator.


## Production Deployment

The backend is deployed on Render.

Build command:

```bash
npm ci && npm run build
```

Start command:

```bash
npm start
```

Production authentication configuration:

```env
CLIENT_URL=https://pixel-mart-client-amber.vercel.app
BETTER_AUTH_URL=https://pixel-mart-client-amber.vercel.app
```

The authentication base URL uses the frontend domain because authentication requests are forwarded through the Next.js API proxy.

Google OAuth callback URL:

```text
https://pixel-mart-client-amber.vercel.app/api/auth/callback/google
```

MongoDB Atlas provides persistent database storage, while GridFS stores digital product files.

## Developer

**Ariful Islam**

GitHub: https://github.com/ariful-arif124

## Project Purpose

This backend was developed as part of PixelMart to demonstrate REST API development, secure authentication, role-based authorization, database management, digital commerce, payment processing, file storage and AI integration.
