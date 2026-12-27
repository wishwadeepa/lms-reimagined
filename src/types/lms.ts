export type NavSection =
  | 'overview'
  | 'courses'
  | 'assignments'
  | 'messages'
  | 'files'
  | 'calendar'
  | 'announcements'
  | 'grades'
  | 'profile';

export interface LmsUser {
  id: number;
  fullname: string;
  username: string;
  department: string;
  indexNo?: string;
  email?: string;
  avatarUrl?: string;
  isLive: boolean;
}

export interface UserProfileDetails {
  id: number;
  username: string;
  fullname: string;
  firstname?: string;
  lastname?: string;
  email?: string;
  department?: string;
  institution?: string;
  city?: string;
  country?: string;
  timezone?: string;
  description?: string;
  avatarUrl?: string;
  mailDisplayNote?: string;
  firstAccessLabel?: string;
  lastAccessLabel?: string;
  firstAccessSec?: number;
  lastAccessSec?: number;
}

export interface BlogEntryItem {
  id: number;
  subject: string;
  summary: string;
  createdLabel: string;
}

export interface EnrolmentMethod {
  id: number;
  type: string;
  name: string;
  status: string | boolean;
  passwordRequired?: boolean;
}

export interface LmsPublicConfig {
  wwwroot: string;
  sitename: string;
  guestlogin: boolean;
  showloginform: boolean;
  enablewebservices: boolean;
  enablemobilewebservice: boolean;
  maintenanceenabled: boolean;
  launchurl: string;
  hasGoogleSso: boolean;
  googleSsoUrl: string;
}

export interface CourseCategory {
  id: number;
  name: string;
  shortLabel: string;
  description: string;
  courseCount?: number | null;
  accentTint: string;
  coverImage?: string;
  url?: string;
}

export interface PublicSubcategory {
  id: number;
  name: string;
  url: string;
}

export interface PublicCourseItem {
  id: number;
  fullname: string;
  summary: string;
  teachers: string[];
  url: string;
}

export interface PublicBreadcrumb {
  id: number | null;
  name: string;
}

export interface PublicCategoryDetail {
  categoryId: number;
  title: string;
  description: string;
  breadcrumbs: PublicBreadcrumb[];
  subcategories: PublicSubcategory[];
  courses: PublicCourseItem[];
  url: string;
}

export interface CourseModule {
  id: number;
  name: string;
  modname: 'resource' | 'assign' | 'quiz' | 'forum' | 'url' | 'page' | 'folder' | 'label' | 'other';
  description?: string;
  url?: string;
  fileUrl?: string;
  completed: boolean;
  dueDate?: string;
  cmid?: number;
  instance?: number;
  tracking?: boolean;
  completionMode?: 'none' | 'manual' | 'auto';
}

export interface CourseSection {
  id: number;
  name: string;
  summary?: string;
  modules: CourseModule[];
}

export interface Course {
  id: number;
  code: string;
  fullname: string;
  categoryId: number;
  categoryName: string;
  department: 'ICT' | 'IAT' | 'ET' | 'AT' | 'FOT';
  semester: string;
  instructor: string;
  credits: number;
  progress: number;
  enrolled: boolean;
  starred?: boolean;
  summary: string;
  coverImage: string;
  nextDeadline?: string;
  startDateSec?: number;
  endDateSec?: number;
  lastAccessSec?: number;
  dateRangeLabel?: string;
  isActiveNow?: boolean;
  sections?: CourseSection[];
}

export type AssignmentStatus = 'due_soon' | 'upcoming' | 'submitted' | 'graded' | 'overdue';

export interface AssignmentFileItem {
  filename: string;
  fileurl: string;
  filesize?: number;
  mimetype?: string;
}

export interface AssignmentSubmissionDetails {
  submissionStatus: string;
  gradingStatus: string;
  canEdit: boolean;
  canSubmit: boolean;
  allowOnlineText: boolean;
  allowFileSubmissions: boolean;
  onlineText: string;
  submittedFiles: AssignmentFileItem[];
  gradeForDisplay?: string;
  feedbackText?: string;
  attemptNumber?: number;
  lastModifiedLabel?: string;
}

export interface Assignment {
  id: number;
  cmid?: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  title: string;
  dueTimestamp: number;
  dueLabel: string;
  status: AssignmentStatus;
  grade?: string;
  maxGrade: number;
  weight: string;
  brief: string;
  submissionNote?: string;
  submissionState?: 'submitted' | 'draft' | 'new' | 'nosubmission' | 'unknown';
  isActionable?: boolean;
  cutoffTimestamp?: number;
  openTimestamp?: number;
  statusChecked?: boolean;
  introAttachments?: AssignmentFileItem[];
  url?: string;
}

export interface AnnouncementAttachment {
  name: string;
  url: string;
  size?: string;
}

export interface Announcement {
  id: string;
  title: string;
  author: string;
  authorAvatarUrl?: string;
  date: string;
  summary: string;
  category: string;
  url?: string;
  discussionId?: number;
  attachments: AnnouncementAttachment[];
  source: 'live';
}

export interface LmsPublicHome {
  sitename: string;
  bannerUrl: string | null;
  announcements: Announcement[];
}

export interface CalendarEvent {
  id: number;
  title: string;
  courseCode: string;
  type: 'deadline' | 'lecture' | 'lab' | 'exam' | 'notice';
  dateIso: string; // YYYY-MM-DD
  timeLabel: string;
  location: string;
  description: string;
  url?: string;
}

export interface GradeItem {
  id: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  itemName: string;
  category: string;
  score: number | null;
  maxScore: number;
  percentage: number | null;
  letter: string;
  feedback?: string;
}

export interface BadgeItem {
  id: number;
  name: string;
  issuer: string;
  description: string;
  dateEarned: string;
  accent: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  context: string;
  timeAgo: string;
  read: boolean;
  kind: 'assignment' | 'forum' | 'grade' | 'system';
  url?: string;
}

export interface QuizItem {
  id: number;
  cmid?: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  title: string;
  timeOpen?: number;
  timeClose?: number;
  dueLabel: string;
  openLabel?: string;
  status?: 'open' | 'upcoming' | 'closed' | 'attempted';
  isActionable?: boolean;
  maxGrade: number;
  bestGrade?: string;
  url?: string;
}

export interface MessageEntry {
  id: number;
  userIdFrom: number;
  senderName: string;
  text: string;
  timeCreated: number;
  timeLabel: string;
  mine: boolean;
}

export interface MessageConversation {
  id: number;
  title: string;
  subtitle: string;
  unreadCount: number;
  isGroup: boolean;
  lastMessage: string;
  lastTimeLabel: string;
  avatarUrl?: string;
  messages: MessageEntry[];
}

export interface CourseGradeSummary {
  courseId: number;
  courseCode: string;
  courseName: string;
  grade: string;
  rawGrade?: number | null;
}

export interface RecentActivityItem {
  id: number;
  name: string;
  courseCode: string;
  courseName: string;
  modname: string;
  url?: string;
}

export interface PrivateFileItem {
  id: string;
  filename: string;
  filepath: string;
  filesize: number;
  mimetype: string;
  timeModified: string;
  url?: string;
}

export interface CourseNote {
  id: number;
  courseId: number;
  content: string;
  publishState: 'personal' | 'course' | 'site';
  createdLabel: string;
}

export interface ForumDiscussionItem {
  id: number;
  forumId: number;
  name: string;
  author: string;
  message: string;
  dateLabel: string;
  replyCount: number;
}

export interface ForumPostItem {
  id: number;
  parentId: number;
  subject: string;
  message: string;
  author: string;
  authorAvatarUrl?: string;
  dateLabel: string;
  canReply: boolean;
}

export interface CoursePageItem {
  id: number;
  cmid: number;
  courseId: number;
  name: string;
  intro: string;
  content: string;
  images: string[];
}

export interface CourseUrlItem {
  id: number;
  cmid: number;
  courseId: number;
  name: string;
  externalUrl: string;
  intro: string;
}

export interface QuizAttemptItem {
  id: number;
  attempt: number;
  state: string;
  sumGrades?: number | null;
  timeFinishLabel: string;
}

export interface QuizAccessInfo {
  canAttempt: boolean;
  isFinished: boolean;
  isPreflightCheckRequired: boolean;
  accessRules: string[];
  preventAccessReasons: string[];
}

export interface QuizChoiceOption {
  name: string;
  inputType: 'radio' | 'checkbox';
  value: string;
  label: string;
  checked: boolean;
}

export interface QuizTextField {
  name: string;
  kind: 'text' | 'textarea' | 'select';
  value: string;
  options?: Array<{value: string; label: string; selected: boolean}>;
}

export interface ParsedQuizQuestion {
  slot: number;
  numberLabel: string;
  type: string;
  statusText: string;
  markText: string;
  prompt: string;
  images: string[];
  sequenceCheckName?: string;
  sequenceCheckValue?: string;
  choices: QuizChoiceOption[];
  fields: QuizTextField[];
  feedbackText?: string;
  correctness?: 'correct' | 'incorrect' | 'partial' | 'unknown';
  unsupportedInteractive: boolean;
}

export interface QuizAttemptPageData {
  attemptId: number;
  attemptNumber: number;
  state: string;
  currentPage: number;
  nextPage: number;
  totalPages: number;
  endTimeSec?: number;
  questions: ParsedQuizQuestion[];
  grade?: number | null;
}

export interface QuizSummaryRow {
  slot: number;
  numberLabel: string;
  status: string;
  mark: string;
  page: number;
}

export interface LmsStateSnapshot {
  courses: Course[];
  categories: CourseCategory[];
  assignments: Assignment[];
  quizzes: QuizItem[];
  announcements: Announcement[];
  events: CalendarEvent[];
  grades: GradeItem[];
  courseGrades: CourseGradeSummary[];
  badges: BadgeItem[];
  notifications: NotificationItem[];
  conversations: MessageConversation[];
  recentItems: RecentActivityItem[];
  privateFiles: PrivateFileItem[];
}
