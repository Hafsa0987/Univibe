CREATE DATABASE IF NOT EXISTS univibe CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE univibe;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  university_id VARCHAR(60) DEFAULT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('student','admin') NOT NULL DEFAULT 'student',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL,
  event_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  venue VARCHAR(180) NOT NULL,
  university VARCHAR(180) DEFAULT NULL,
  registration_deadline DATE NOT NULL,
  capacity INT NOT NULL DEFAULT 100,
  description TEXT NOT NULL,
  image_url VARCHAR(500) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS registrations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  event_id INT NOT NULL,
  attendance TINYINT(1) NOT NULL DEFAULT 0,
  registered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_registration (user_id, event_id),
  CONSTRAINT fk_reg_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reg_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);


CREATE TABLE IF NOT EXISTS event_suggestions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL,
  event_date DATE NOT NULL,
  venue VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_suggestion_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS announcements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Make sure the university column exists (for databases created before this column was added).
ALTER TABLE events ADD COLUMN IF NOT EXISTS university VARCHAR(180) NULL AFTER venue;

-- Demo seed: 18 events from Dec 2026 to Apr 2027, each with its university (searchable on Google Maps).
DELETE FROM registrations;
DELETE FROM events;

INSERT INTO events (title,category,event_date,start_time,end_time,venue,university,registration_deadline,capacity,description,image_url) VALUES
('Tech & Innovation Summit','Technology','2026-12-05','10:00:00','14:00:00','Main Auditorium','FAST-NUCES, Lahore','2026-12-02',180,'Meet student innovators, explore emerging technologies, and hear practical insights from industry speakers. Includes talks, demos, networking and a student project showcase.','assets/images/event-01.jpg'),
('AI & Robotics Expo','Technology','2026-12-08','09:30:00','15:00:00','Innovation Lab','University of Engineering and Technology (UET), Lahore','2026-12-06',180,'Explore student-built robots, AI demonstrations and emerging technology projects.','assets/images/event-05.jpg'),
('Startup Pitch Night','Competition','2026-12-14','16:00:00','19:00:00','Business School Hall','Lahore University of Management Sciences (LUMS), Lahore','2026-12-12',100,'Pitch your startup idea to mentors and a panel of judges. Get feedback and connect with future collaborators.','assets/images/event-07.jpg'),
('Winter Charity Carnival','Cultural','2027-01-09','11:00:00','18:00:00','Central Lawn','Forman Christian College, Lahore','2027-01-07',300,'Enjoy games, food stalls, student performances and a campus charity drive.','assets/images/event-06.jpg'),
('Data Science Bootcamp','Workshop','2027-01-12','10:00:00','16:00:00','Computer Lab 3','Information Technology University (ITU), Lahore','2027-01-10',70,'A full-day hands-on bootcamp covering Python, data cleaning, visualisation and a first machine-learning model. Bring your laptop.','assets/images/event-03.jpg'),
('Campus Music Fest','Cultural','2027-01-16','17:00:00','21:00:00','Sports Ground','Government College University (GCU), Lahore','2027-01-13',350,'An evening of live performances, student bands, food stalls and campus energy. Bring your friends and enjoy a memorable night.','assets/images/event-02.jpg'),
('Entrepreneurship Seminar','Seminar','2027-01-20','11:00:00','13:30:00','Seminar Hall B','University of the Punjab, Lahore','2027-01-18',150,'Founders and investors share lessons on building a business from campus, raising funds and avoiding common mistakes.','assets/images/event-10.jpg'),
('UI/UX Design Workshop','Workshop','2027-01-23','13:00:00','16:00:00','Design Lab 2','National College of Arts (NCA), Lahore','2027-01-21',60,'A hands-on workshop covering user research, wireframing, prototyping and presenting a clear design case study. Bring your laptop.','assets/images/event-03.jpg'),
('Creative Writing Circle','Workshop','2027-01-30','12:00:00','14:00:00','Library Seminar Room','Kinnaird College for Women, Lahore','2027-01-28',50,'Share short stories and poetry, practise creative writing and exchange feedback in a friendly circle.','assets/images/event-11.jpg'),
('Inter-University Coding Challenge','Competition','2027-02-06','09:00:00','15:00:00','Computer Science Block','COMSATS University Islamabad','2027-02-03',120,'Form a team, solve real programming problems and compete with talented students. Prizes and participation certificates will be awarded.','assets/images/event-04.jpg'),
('Annual Science Fair','Technology','2027-02-10','10:00:00','15:00:00','Science Block Atrium','University of Engineering and Technology (UET), Lahore','2027-02-07',200,'Student teams present working prototypes and research posters to faculty judges and visitors.','assets/images/event-05.jpg'),
('Photography Walk','Workshop','2027-02-13','10:00:00','13:00:00','University Gardens','University of the Punjab, Lahore','2027-02-12',45,'Learn composition and visual storytelling during a guided campus photo walk.','assets/images/event-08.jpg'),
('Inter-Department Football Cup','Sports','2027-02-20','09:00:00','17:00:00','Sports Complex','University of Central Punjab (UCP), Lahore','2027-02-17',220,'Support your department in a friendly football tournament and cheer for your team.','assets/images/event-09.jpg'),
('Winter Open Mic','Cultural','2027-02-27','17:00:00','20:00:00','Amphitheatre','Beaconhouse National University (BNU), Lahore','2027-02-25',160,'An evening of poetry, acoustic music, comedy and spoken word performances.','assets/images/event-12.jpg'),
('Career & Internship Fair','Seminar','2027-03-06','10:00:00','16:00:00','Main Convention Hall','National University of Sciences and Technology (NUST), Islamabad','2027-03-03',400,'Meet recruiters, explore internships and get career advice from professionals.','assets/images/event-10.jpg'),
('Inter-University Debate Championship','Competition','2027-03-13','10:00:00','17:00:00','Main Seminar Hall','Lahore University of Management Sciences (LUMS), Lahore','2027-03-10',120,'Teams from universities across the country argue it out in parliamentary-style rounds. Certificates for all participants.','assets/images/event-04.jpg'),
('Spring Cultural Festival','Cultural','2027-03-20','12:00:00','20:00:00','Central Lawn','Government College University (GCU), Lahore','2027-03-17',500,'Food stalls, folk performances, art exhibits and live music to welcome spring on campus.','assets/images/event-02.jpg'),
('Inter-University Cricket League','Sports','2027-04-03','09:00:00','18:00:00','Cricket Ground','University of Management and Technology (UMT), Lahore','2027-03-30',250,'Cheer on university teams in a day-long T20 cricket league with a final under the lights.','assets/images/event-09.jpg');


-- UniVibe organizer marketplace migration (safe to re-run on supported MySQL/MariaDB versions).
ALTER TABLE users MODIFY role ENUM('student','admin','organizer') NOT NULL DEFAULT 'student';
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_suspended TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS phone VARCHAR(40) DEFAULT NULL, ADD COLUMN IF NOT EXISTS whatsapp_opt_in TINYINT(1) NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS platform_settings (setting_key VARCHAR(100) PRIMARY KEY, setting_value TEXT NOT NULL);
ALTER TABLE events ADD COLUMN IF NOT EXISTS owner_id INT NULL, ADD COLUMN IF NOT EXISTS approval_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved', ADD COLUMN IF NOT EXISTS package_id INT NULL, ADD COLUMN IF NOT EXISTS promotion_status ENUM('none','pending','paid') NOT NULL DEFAULT 'none';
CREATE TABLE IF NOT EXISTS organizer_profiles (user_id INT PRIMARY KEY, organization_name VARCHAR(180) NOT NULL, phone VARCHAR(40) DEFAULT NULL, description TEXT DEFAULT NULL, verified TINYINT(1) NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS packages (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, price DECIMAL(10,2) NOT NULL DEFAULT 0, description TEXT NOT NULL, benefits TEXT NOT NULL, active TINYINT(1) NOT NULL DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS organizer_orders (id INT AUTO_INCREMENT PRIMARY KEY, organizer_id INT NOT NULL, event_id INT NULL, package_id INT NOT NULL, amount DECIMAL(10,2) NOT NULL, payment_method VARCHAR(60) DEFAULT 'manual', payment_reference VARCHAR(120) DEFAULT NULL, payment_status ENUM('pending','paid','rejected','refunded') NOT NULL DEFAULT 'pending', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(organizer_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE SET NULL, FOREIGN KEY(package_id) REFERENCES packages(id));
CREATE TABLE IF NOT EXISTS notification_log (id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NULL, event_id INT NULL, channel ENUM('email','whatsapp','in_app') NOT NULL, message TEXT NOT NULL, status VARCHAR(40) NOT NULL DEFAULT 'queued', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
INSERT INTO packages(name,price,description,benefits,active) SELECT 'Starter',0,'Basic event listing','Standard listing; registration tracking',1 WHERE NOT EXISTS (SELECT 1 FROM packages);
INSERT INTO packages(name,price,description,benefits,active) SELECT 'Campus Boost',3000,'Featured campus promotion','Featured placement; homepage highlight; email campaign; analytics',1 WHERE NOT EXISTS (SELECT 1 FROM packages WHERE name='Campus Boost');
INSERT INTO packages(name,price,description,benefits,active) SELECT 'Premium Campaign',8000,'Priority promotional campaign','Priority placement; banner; email campaign; WhatsApp option; analytics report',1 WHERE NOT EXISTS (SELECT 1 FROM packages WHERE name='Premium Campaign');

CREATE TABLE IF NOT EXISTS event_views (id INT AUTO_INCREMENT PRIMARY KEY, event_id INT NOT NULL, viewed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX(event_id), FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE);
