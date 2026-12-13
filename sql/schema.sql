CREATE DATABASE IF NOT EXISTS FYP CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE FYP;

-- 1. Academic Departments
CREATE TABLE IF NOT EXISTS Department (
    DepartmentCode VARCHAR(15) PRIMARY KEY,
    DepartmentName VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB;

-- 2. Programs / Options
CREATE TABLE IF NOT EXISTS `Option` (
    OptionCode VARCHAR(15) PRIMARY KEY,
    OptionName VARCHAR(100) NOT NULL,
    Levels VARCHAR(120) NULL,
    DepartmentCode VARCHAR(15) NOT NULL,
    CONSTRAINT fk_option_dept
        FOREIGN KEY (DepartmentCode) REFERENCES Department(DepartmentCode)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 3. Students
CREATE TABLE IF NOT EXISTS Student (
    StudentRegNumber VARCHAR(20) PRIMARY KEY,
    StudentFirstName VARCHAR(50) NOT NULL,
    StudentLastName VARCHAR(50) NOT NULL,
    StudentGender ENUM('Male', 'Female', 'Other') NOT NULL,
    StudentEmail VARCHAR(100) NOT NULL UNIQUE,
    StudentPhoneNumber VARCHAR(20) NOT NULL UNIQUE,
    PasswordHash VARCHAR(255) NOT NULL,
    ProfilePicture VARCHAR(255) NULL,
    OptionCode VARCHAR(15) NOT NULL,
    CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_student_option
        FOREIGN KEY (OptionCode) REFERENCES `Option`(OptionCode)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 4. Supervisors, Coordinators (HODs) & MIS Admins
CREATE TABLE IF NOT EXISTS Supervisor (
    SupervisorEmail VARCHAR(100) PRIMARY KEY,
    SupervisorFirstName VARCHAR(50) NOT NULL,
    SupervisorLastName VARCHAR(50) NOT NULL,
    SupervisorPhoneNumber VARCHAR(20) NOT NULL UNIQUE,
    PasswordHash VARCHAR(255) NOT NULL,
    ProfilePicture VARCHAR(255) NULL,
    Role ENUM('Supervisor', 'Coordinator', 'MIS_Admin') NOT NULL DEFAULT 'Supervisor',
    OptionCode VARCHAR(15) NULL,
    CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_supervisor_option
        FOREIGN KEY (OptionCode) REFERENCES `Option`(OptionCode)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

-- 5. Final Year Projects
CREATE TABLE IF NOT EXISTS Project (
    ProjectCode VARCHAR(30) PRIMARY KEY,
    ProjectName VARCHAR(200) NOT NULL,
    ProjectProblems TEXT NOT NULL,
    ProjectSolutions TEXT NOT NULL,
    ProjectAbstract TEXT NOT NULL,
    ProjectDissertation VARCHAR(255) NULL,
    ProjectSourceCodes VARCHAR(255) NULL,
    ProjectStatus ENUM('Pending', 'Approved', 'Ready_For_Defense', 'Rejected', 'Completed') NOT NULL DEFAULT 'Pending',
    SimilarityScore DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    MatchedProjectCode VARCHAR(30) NULL,
    StudentRegNumber VARCHAR(20) NOT NULL,
    OptionCode VARCHAR(15) NOT NULL,
    SupervisorEmail VARCHAR(100) NULL,
    RejectionReason VARCHAR(500) NULL,
    SubmittedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FULLTEXT INDEX idx_project_search (ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract),
    CONSTRAINT fk_proj_student
        FOREIGN KEY (StudentRegNumber) REFERENCES Student(StudentRegNumber)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_proj_option
        FOREIGN KEY (OptionCode) REFERENCES `Option`(OptionCode)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_proj_supervisor
        FOREIGN KEY (SupervisorEmail) REFERENCES Supervisor(SupervisorEmail)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

-- 6. Multi-Student Project Team Junction
CREATE TABLE IF NOT EXISTS ProjectTeam (
    ProjectCode VARCHAR(30) NOT NULL,
    StudentRegNumber VARCHAR(20) NOT NULL,
    PRIMARY KEY (ProjectCode, StudentRegNumber),
    CONSTRAINT fk_team_project
        FOREIGN KEY (ProjectCode) REFERENCES Project(ProjectCode)
        ON DELETE CASCADE,
    CONSTRAINT fk_team_student
        FOREIGN KEY (StudentRegNumber) REFERENCES Student(StudentRegNumber)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. Student-Supervisor Interaction Messages
CREATE TABLE IF NOT EXISTS InteractionMessage (
    MessageID INT AUTO_INCREMENT PRIMARY KEY,
    ProjectCode VARCHAR(30) NOT NULL,
    SenderRole ENUM('Student', 'Supervisor', 'Coordinator') NOT NULL,
    SenderIdentifier VARCHAR(100) NOT NULL,
    MessageBody TEXT NOT NULL,
    SentAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_msg_project
        FOREIGN KEY (ProjectCode) REFERENCES Project(ProjectCode)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 8. Source Code File Hashes (Anti-Code-Cloning)
CREATE TABLE IF NOT EXISTS SourceCodeHash (
    HashID INT AUTO_INCREMENT PRIMARY KEY,
    ProjectCode VARCHAR(30) NOT NULL,
    FileName VARCHAR(255) NOT NULL,
    FileSHA256 CHAR(64) NOT NULL,
    INDEX idx_sha256 (FileSHA256),
    CONSTRAINT fk_hash_project
        FOREIGN KEY (ProjectCode) REFERENCES Project(ProjectCode)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 9. User Notifications (Student, Lecturer, Coordinator/HOD)
CREATE TABLE IF NOT EXISTS Notification (
    NotificationID INT AUTO_INCREMENT PRIMARY KEY,
    RecipientIdentifier VARCHAR(100) NOT NULL,
    RecipientRole ENUM('Student', 'Supervisor', 'Coordinator', 'MIS_Admin') NOT NULL,
    Title VARCHAR(160) NOT NULL,
    Message VARCHAR(500) NOT NULL,
    LinkUrl VARCHAR(255) NULL,
    IsRead BOOLEAN NOT NULL DEFAULT FALSE,
    CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_notif_recipient (RecipientIdentifier, IsRead, CreatedAt)
) ENGINE=InnoDB;
