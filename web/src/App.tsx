import { lazy, Suspense, type ComponentType } from "react";
import type React from "react";
import { Navigate, Route, Routes } from "react-router";
import { flags } from "./flags";
import { Loading } from "./components/ui";
import { Landing } from "./pages/Landing";
import { ErrorBoundary, NotFound } from "./pages/Problem";
import { RequireRole } from "./session";

// Only the landing page is in the first file (UX-3a; owner request 2026-12-26: 120 KB at most). Every portal, and the sign-in, comes when
// somebody opens it, with the words it needs. `part(load, "Name")` is one named export of a module.
type Page = { default: ComponentType<Record<string, unknown>> };
const files = new Map<() => Promise<unknown>, object | null>(); // each file, once it is here
const fetched = (load: () => Promise<unknown>) => Promise.all([load(), import("./i18n/all")]).then(([m]) => { files.set(load, m as object); return m; });
function part<M extends object>(load: () => Promise<M>, name: keyof M & string) {
  if (!files.has(load)) files.set(load, null);
  const page = (m: object): Page => ({ default: (m as Record<string, Page["default"]>)[name] });
  return lazy(() => {
    const here = files.get(load);
    // a file that is here is used at once, without a promise: moving between its pages never shows the loading blocks
    return here ? { then: (use: (page: Page) => void) => use(page(here)) } as Promise<Page> : fetched(load).then((m) => page(m as object));
  });
}
/** Every page's file (the tests load them first). */
export const loadPages = () => Promise.all([...files.keys()].map(fetched));
const Legal = lazy(() => import("./pages/Legal").then((m) => ({ default: m.Legal }))); // its words are the first pages'
const Demo = lazy(() => import("./pages/Demo").then((m) => ({ default: m.Demo }))); // and this one has its own
const PortalChooser = part(() => import("./pages/Portals"), "PortalChooser"); // development only
const Login = part(() => import("./pages/patient/Login"), "Login");
const patientMod = () => import("./pages/patient/all");
const Account = part(patientMod, "Account");
const Appointments = part(patientMod, "Appointments");
const Ask = part(patientMod, "Ask");
const Capture = part(patientMod, "Capture");
const CareDocument = part(patientMod, "CareDocument");
const CaregiverFrame = part(patientMod, "CaregiverFrame");
const CareIndex = part(patientMod, "CareIndex");
const CareRoute = part(patientMod, "CareRoute");
const Caregiving = part(patientMod, "Caregiving");
const ConsentCenter = part(patientMod, "ConsentCenter");
const QrConsentPage = part(patientMod, "QrConsentPage");
const DocumentPage = part(patientMod, "DocumentPage");
const EmergencyProfile = part(patientMod, "EmergencyProfile");
const Family = part(patientMod, "Family");
const HealthSummary = part(patientMod, "HealthSummary");
const Home = part(patientMod, "Home");
const Inbox = part(patientMod, "Inbox");
const LabTests = part(patientMod, "LabTests");
const MedicineLog = part(patientMod, "MedicineLog");
const Medicines = part(patientMod, "Medicines");
const More = part(patientMod, "More");
const OfflinePage = part(patientMod, "OfflinePage");
const OwnHistory = part(patientMod, "OwnHistory");
const Symptoms = part(patientMod, "Symptoms");
const Vaccinations = part(patientMod, "Vaccinations");
const PhoneReminders = part(patientMod, "PhoneReminders");
const PrimaryCare = part(patientMod, "PrimaryCare");
const Profile = part(patientMod, "Profile");
const Records = part(patientMod, "Records");
const RecordCheck = part(patientMod, "RecordCheck");
const Reminders = part(patientMod, "Reminders");
const Timeline = part(patientMod, "Timeline");
const Trends = part(patientMod, "Trends");
const EmergencyPage = part(patientMod, "EmergencyPage");
const FirstAid = part(patientMod, "FirstAid");
const Triage = part(patientMod, "Triage");
const VisitNote = part(patientMod, "VisitNote");
const Vitals = part(patientMod, "Vitals");
const PatientShell = part(patientMod, "PatientShell");
const StaffShell = part(() => import("./shells/Shells"), "StaffShell");
const StaffAccount = part(() => import("./components/Sessions"), "StaffAccount");
const doctorMod = () => import("./pages/doctor/doctor");
const doctorOther = () => import("./pages/doctor/Other");
const doctorAppointments = () => import("./pages/doctor/Appointments");
const doctorPatients = () => import("./pages/doctor/Patients");
const doctorWs = () => import("./pages/doctor/Workspace");
const verifierMod = () => import("./pages/verifier/Verifier");
const consoleMod = () => import("./pages/console/console");
const consoleAdmin = () => import("./pages/console/Admin");
const consoleReviewer = () => import("./pages/console/Reviewer");
const DoctorFrame = part(doctorMod, "DoctorFrame");
const AllAlerts = part(doctorOther, "AllAlerts");
const BreakGlass = part(doctorOther, "BreakGlass");
const Credentials = part(doctorOther, "Credentials");
const DoctorAppointments = part(doctorAppointments, "DoctorAppointments");
const Patients = part(doctorPatients, "Patients");
const Workspace = part(doctorWs, "Workspace");
const SummaryPage = part(doctorWs, "SummaryPage");
const DoctorTimeline = part(doctorWs, "DoctorTimeline");
const DoctorTrends = part(doctorWs, "DoctorTrends");
const SearchPage = part(doctorWs, "SearchPage");
const AlertsPage = part(doctorWs, "AlertsPage");
const ThresholdsPage = part(doctorWs, "ThresholdsPage");
const DoctorDocument = part(doctorWs, "DoctorDocument");
const VerifierFrame = part(verifierMod, "VerifierFrame");
const AssistStart = part(verifierMod, "AssistStart");
const AssistQueue = part(verifierMod, "AssistQueue");
const AssistDocument = part(verifierMod, "AssistDocument");
const AssistVitals = part(verifierMod, "AssistVitals");
const AssistTriage = part(verifierMod, "AssistTriage");
const ConsoleIndex = part(consoleMod, "ConsoleIndex");
const OnlyRole = part(consoleMod, "OnlyRole");
const RulesPage = part(consoleReviewer, "RulesPage");
const ReviewsPage = part(consoleReviewer, "ReviewsPage");
const CredentialsPage = part(consoleAdmin, "CredentialsPage");
const StaffPage = part(consoleAdmin, "StaffPage");
const CatalogPage = part(consoleAdmin, "CatalogPage");
const AuditPage = part(consoleAdmin, "AuditPage");
const MetricsPage = part(consoleAdmin, "MetricsPage");

const reviewer = (page: React.ReactNode) => <OnlyRole role="clinical_reviewer">{page}</OnlyRole>;
const admin = (page: React.ReactNode) => <OnlyRole role="admin">{page}</OnlyRole>;

export function AppRoutes() {
  return (
    <ErrorBoundary>
    <Suspense fallback={<Loading lines={3} />}>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/bn" element={<Landing />} />
      <Route path="/en" element={<Landing />} />
      <Route path="/privacy" element={<Legal key="privacy" doc="privacy" />} />
      <Route path="/terms" element={<Legal key="terms" doc="terms" />} />
      <Route path="/demo" element={<Demo />} />
      {flags.devPortals && <Route path="/portals" element={<PortalChooser />} />}
      <Route path="/patient/login" element={<Login key="patient" portal="patient" />} />
      <Route path="/patient/register" element={<Login key="patient-new" portal="patient" signup />} />
      <Route path="/patient/take-over" element={<Login key="patient-over" portal="patient" signup takeOver />} />
      <Route path="/patient/offline" element={<OfflinePage />} />
      <Route element={<RequireRole role="patient" login="/patient/login" />}>
        <Route path="/patient" element={<PatientShell />}>
          <Route index element={<Home />} />
          <Route path="timeline" element={<Timeline />} />
          <Route path="capture" element={<Capture />} />
          <Route path="consent" element={<ConsentCenter />} />
          <Route path="more" element={<More />} />
          <Route path="documents/:id" element={<DocumentPage />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="profile" element={<Profile />} />
          <Route path="account" element={<Account />} />
          <Route path="records" element={<Records />} />
          <Route path="appointments" element={<Appointments />} />
          <Route path="ask" element={<Ask />} />
          <Route path="summary" element={<HealthSummary />} />
          <Route path="trends" element={<Trends />} />
          <Route path="check" element={<RecordCheck />} />
          <Route path="consent/qr/:ref" element={<QrConsentPage />} />
          <Route path="vitals" element={<Vitals />} />
          <Route path="care" element={<PrimaryCare />} />
          <Route path="vaccinations" element={<Vaccinations />} />
          <Route path="symptoms" element={<Symptoms />} />
          <Route path="own-history" element={<OwnHistory />} />
          <Route path="medicine-log" element={<MedicineLog />} />
          <Route path="visit-note" element={<VisitNote />} />
          <Route path="medicines" element={<Medicines />} />
          <Route path="lab-tests" element={<LabTests />} />
          <Route path="reminders" element={<Reminders />} />
          <Route path="reminders/phone" element={<PhoneReminders />} />
          <Route path="help" element={<Triage />} />
          <Route path="first-aid" element={<FirstAid />} />
          <Route path="emergency" element={<EmergencyPage />} />
          {flags.emergencyAccess && <Route path="emergency-profile" element={<EmergencyProfile />} />}
          <Route path="family" element={<Family />} />
          <Route path="caregiving" element={<Caregiving />} />
          <Route path="for/:pid" element={<CaregiverFrame />}>
            <Route index element={<CareIndex />} />
            <Route path="timeline" element={<CareRoute scope="view_timeline" />} />
            <Route path="documents" element={<CareRoute scope="view_documents" />} />
            <Route path="upload" element={<CareRoute scope="upload_documents" />} />
            <Route path="documents/:docId" element={<CareDocument />} />
          </Route>
          <Route path="*" element={<Navigate to="/patient" replace />} />
        </Route>
      </Route>
      <Route path="/doctor/login" element={<Login key="doctor" portal="doctor" />} />
      <Route path="/doctor/register" element={<Login key="doctor-new" portal="doctor" signup />} />
      <Route element={<RequireRole role="doctor" login="/doctor/login" />}>
        <Route path="/doctor" element={<StaffShell portal="doctor" />}>
          <Route element={<DoctorFrame />}>
            <Route index element={<Patients />} />
            <Route path="appointments" element={<DoctorAppointments />} />
            <Route path="alerts" element={<AllAlerts />} />
            <Route path="credentials" element={<Credentials />} />
            <Route path="account" element={<StaffAccount />} />
            {flags.emergencyAccess && <Route path="emergency" element={<BreakGlass />} />}
            <Route path="patients/:pid" element={<Workspace />}>
              <Route index element={<SummaryPage />} />
              <Route path="timeline" element={<DoctorTimeline />} />
              <Route path="trends" element={<DoctorTrends />} />
              <Route path="search" element={<SearchPage />} />
              <Route path="alerts" element={<AlertsPage />} />
              <Route path="thresholds" element={<ThresholdsPage />} />
              <Route path="documents/:docId" element={<DoctorDocument />} />
            </Route>
            <Route path="*" element={<Navigate to="/doctor" replace />} />
          </Route>
        </Route>
      </Route>
      <Route path="/verifier/login" element={<Login key="verifier" portal="verifier" />} />
      <Route path="/verifier/register" element={<Login key="verifier-new" portal="verifier" signup />} />
      <Route element={<RequireRole role="verifier" login="/verifier/login" />}>
        <Route path="/verifier" element={<StaffShell portal="verifier" />}>
          <Route element={<VerifierFrame />}>
            <Route index element={<AssistStart />} />
            <Route path="queue" element={<AssistQueue />} />
            <Route path="vitals" element={<AssistVitals />} />
            <Route path="triage" element={<AssistTriage />} />
            <Route path="account" element={<StaffAccount />} />
            <Route path="documents/:id" element={<AssistDocument />} />
            <Route path="*" element={<Navigate to="/verifier" replace />} />
          </Route>
        </Route>
      </Route>
      <Route path="/console/login" element={<Login key="console" portal="console" />} />
      <Route element={<RequireRole role={["clinical_reviewer", "admin"]} login="/console/login" />}>
        <Route path="/console" element={<StaffShell portal="console" />}>
          <Route index element={<ConsoleIndex />} />
          <Route path="rules" element={reviewer(<RulesPage />)} />
          {flags.emergencyAccess && <Route path="reviews" element={reviewer(<ReviewsPage />)} />}
          <Route path="credentials" element={admin(<CredentialsPage />)} />
          <Route path="staff" element={admin(<StaffPage />)} />
          <Route path="catalog" element={admin(<CatalogPage />)} />
          <Route path="audit" element={admin(<AuditPage />)} />
          <Route path="metrics" element={admin(<MetricsPage />)} />
          <Route path="account" element={<StaffAccount />} />
          <Route path="*" element={<Navigate to="/console" replace />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
    </Suspense>
    </ErrorBoundary>
  );
}
