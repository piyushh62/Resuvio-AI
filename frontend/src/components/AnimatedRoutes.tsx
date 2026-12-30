import { lazy } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { PageTransition } from "./PageTransition";
import { Navbar } from "./Navbar";
import { Footer } from "./Footer";
import ProtectedRoute from "./ProtectedRoute";
import Home from "../pages/Home";

const DashboardLayout = lazy(() =>
  import("./dashboard/DashboardLayout").then(({ DashboardLayout }) => ({ default: DashboardLayout }))
);

const AnalyzeResume = lazy(() => import("../pages/AnalyzeResume"));
const ResumeBuilder = lazy(() => import("../pages/ResumeBuilder"));
const JobMatch = lazy(() => import("../pages/JobMatch"));
const NotFound = lazy(() => import("../pages/NotFound"));
const DashboardHome = lazy(() => import("../pages/dashboard/DashboardHome"));
const CoverLetterGenerator = lazy(() => import("../pages/dashboard/CoverLetterGenerator"));
const MyDocuments = lazy(() => import("../pages/dashboard/MyDocuments"));
const HelpAndTips = lazy(() => import("../pages/dashboard/HelpAndTips"));
const ContactPage = lazy(() => import("../pages/ContactPage"));
const PrivacyPolicy = lazy(() => import("../pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("../pages/TermsOfService"));
const CookiePolicy = lazy(() => import("../pages/CookiePolicy"));
const RefundPolicy = lazy(() => import("../pages/RefundPolicy"));
const PricingPage = lazy(() => import("../pages/PricingPage"));
const BlogPage = lazy(() => import("../pages/BlogPage"));
const BlogArticle = lazy(() => import("../pages/BlogArticle"));
const ReferralPage = lazy(() => import("../pages/ReferralPage"));
const LoginPage = lazy(() => import("../pages/LoginPage"));
const SignupPage = lazy(() => import("../pages/SignupPage"));

export const AnimatedRoutes = () => {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        {/* Main site routes */}
        <Route
          path="/"
          element={
            <PageTransition>
              <Navbar />
              <main className="flex-grow">
                <Home />
              </main>
              <Footer />
            </PageTransition>
          }
        />
        <Route path="/analyze" element={<Navigate to="/dashboard/analyze" replace />} />
        <Route path="/builder" element={<Navigate to="/dashboard/builder" replace />} />
        <Route path="/job-match" element={<Navigate to="/dashboard/job-match" replace />} />

        {/* Login route */}
        <Route
          path="/login"
          element={
            <PageTransition>
              <Navbar />
              <main className="flex-grow">
                <LoginPage />
              </main>
              <Footer />
            </PageTransition>
          }
        />

        {/* Signup route */}
        <Route
          path="/signup"
          element={
            <PageTransition>
              <Navbar />
              <main className="flex-grow">
                <SignupPage />
              </main>
              <Footer />
            </PageTransition>
          }
        />

        {/* Public content pages */}
        {[
          { path: "/contact", element: <ContactPage /> },
          { path: "/privacy", element: <PrivacyPolicy /> },
          { path: "/terms", element: <TermsOfService /> },
          { path: "/cookies", element: <CookiePolicy /> },
          { path: "/refund-policy", element: <RefundPolicy /> },
          { path: "/pricing", element: <PricingPage /> },

          { path: "/blog", element: <BlogPage /> },
          { path: "/blog/:slug", element: <BlogArticle /> },
        ].map(({ path, element }) => (
          <Route
            key={path}
            path={path}
            element={
              <PageTransition>
                <Navbar />
                <main className="flex-grow">{element}</main>
                <Footer />
              </PageTransition>
            }
          />
        ))}

        {/* Dashboard routes - Protected */}
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<DashboardLayout />}>
            <Route index element={<PageTransition><DashboardHome /></PageTransition>} />
            <Route path="analyze" element={<PageTransition><AnalyzeResume /></PageTransition>} />
            <Route path="builder" element={<PageTransition><ResumeBuilder /></PageTransition>} />
            <Route path="job-match" element={<PageTransition><JobMatch /></PageTransition>} />
            <Route path="cover-letter" element={<PageTransition><CoverLetterGenerator /></PageTransition>} />
            <Route path="my-documents" element={<PageTransition><MyDocuments /></PageTransition>} />
            <Route path="help" element={<PageTransition><HelpAndTips /></PageTransition>} />
            <Route path="referral" element={<PageTransition><ReferralPage /></PageTransition>} />
          </Route>
        </Route>

        {/* 404 route */}
        <Route path="*" element={<PageTransition><NotFound /></PageTransition>} />
      </Routes>
    </AnimatePresence>
  );
};
