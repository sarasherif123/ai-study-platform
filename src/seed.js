require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Course = require('./models/Course');
const Enrollment = require('./models/Enrollment');
const Material = require('./models/Material');
const SavedMaterial = require('./models/SavedMaterial');
const Summary = require('./models/Summary');
const Explanation = require('./models/Explanation');
const Assessment = require('./models/Assessment');
const Question = require('./models/Question');
const Attempt = require('./models/Attempt');
const Answer = require('./models/Answer');
const WeakTopic = require('./models/WeakTopic');
const LectureChatMessage = require('./models/LectureChatMessage');
const VideoRecommendation = require('./models/VideoRecommendation');

const COURSES_SEED = [
  // Year 1
  {
    code: 'CS101',
    name: 'Introduction to Computer Science',
    year: 1,
    semester: 1,
    description: 'Foundations of computing, binary representation, logic gates, and structured programming.',
  },
  {
    code: 'CS102',
    name: 'Programming & Problem Solving',
    year: 1,
    semester: 2,
    description: 'Control flow, functions, recursion, arrays, pointers, and memory fundamentals.',
  },
  // Year 2
  {
    code: 'CS201',
    name: 'Data Structures & Algorithms',
    year: 2,
    semester: 1,
    description: 'Linked lists, stacks, queues, trees, heaps, graphs, sorting, and Big-O complexity.',
  },
  {
    code: 'CS202',
    name: 'Database Management Systems',
    year: 2,
    semester: 2,
    description: 'ER modeling, relational algebra, SQL, normalization (1NF-BCNF), and indexing.',
  },
  // Year 3
  {
    code: 'CS301',
    name: 'Operating Systems',
    year: 3,
    semester: 1,
    description: 'Processes, threads, CPU scheduling, synchronization, deadlocks, memory management, and file systems.',
  },
  {
    code: 'CS302',
    name: 'Computer Networks',
    year: 3,
    semester: 2,
    description: 'OSI and TCP/IP layers, HTTP/DNS, reliable transport, congestion control, and routing.',
  },
  // Year 4
  {
    code: 'CS401',
    name: 'Artificial Intelligence',
    year: 4,
    semester: 1,
    description: 'Search algorithms, heuristic optimization, knowledge representation, and machine learning.',
  },
  {
    code: 'CS402',
    name: 'Software Engineering',
    year: 4,
    semester: 2,
    description: 'SDLC models, agile user stories, UML design, architecture patterns, and software testing.',
  },
];

const MATERIALS_CONTENT = {
  CS301_L5: {
    courseCode: 'CS301',
    title: 'Lecture 5: Deadlocks',
    type: 'Lecture',
    fileFormat: 'TXT',
    filename: 'cs301_lecture5_deadlocks.txt',
    extractedText: `Operating Systems - Lecture 5: Deadlocks

1. Definition of Deadlock
A deadlock is a situation in which a set of blocked processes each holds a resource and waits to acquire a resource held by another process in the set. Because every process is waiting on another, none of the processes can proceed, release their resources, or finish execution.

2. System Model and Resource Allocation
A system consists of a finite number of resources distributed among competing processes. Resources are partitioned into types (such as CPU cycles, memory space, I/O devices, mutex locks, and semaphores). Each resource type has a number of identical instances. Under normal operation, a process uses a resource in three phases: Request, Use, and Release.

3. Four Necessary Conditions for Deadlock (Coffman Conditions)
A deadlock situation can arise if and only if the following four conditions hold simultaneously in a system:
- Mutual Exclusion: At least one resource must be held in a non-sharable mode. Only one process at a time can use the resource.
- Hold and Wait: A process must be holding at least one resource and waiting to acquire additional resources that are currently being held by other processes.
- No Preemption: Resources cannot be forcibly taken away from a process; a resource can be released only voluntarily by the process holding it after that process has completed its task.
- Circular Wait: A closed chain of processes {P0, P1, ..., Pn} exists such that P0 is waiting for a resource held by P1, P1 is waiting for a resource held by P2, and Pn is waiting for a resource held by P0.

4. Resource-Allocation Graph (RAG)
Deadlocks can be described precisely using a directed graph called a Resource-Allocation Graph. Vertices are partitioned into Processes (circles) and Resource Types (rectangles with dots for instances). A request edge Pi -> Rj indicates process Pi requested an instance of Rj. An assignment edge Rj -> Pi indicates an instance of Rj has been allocated to Pi.
If the graph contains no cycles, then no process is deadlocked. If the graph contains a cycle and each resource type has only a single instance, then a deadlock has occurred. If each resource type has multiple instances, a cycle is a necessary but not sufficient condition for deadlock.

5. Methods for Handling Deadlocks
There are four primary strategies to deal with deadlocks:
- Deadlock Prevention: Ensure that at least one of the four necessary Coffman conditions cannot hold. For example, requiring a process to request all resources upfront eliminates Hold and Wait, while imposing a total ordering on resource types prevents Circular Wait.
- Deadlock Avoidance: The OS receives advance information about the maximum resources each process will need. Using this information, an algorithm like Banker's Algorithm checks whether granting a request leaves the system in a safe state. A safe state guarantees there exists a safe sequence in which all processes can complete.
- Deadlock Detection and Recovery: Allow deadlocks to occur, periodically run a detection algorithm (wait-for graph for single-instance resources or matrix reduction for multiple instances), and recover by terminating processes or preempting resources.
- Ignore the Problem (Ostrich Algorithm): Pretend deadlocks never occur. Used by many general-purpose operating systems such as UNIX and Windows when deadlocks are rare and prevention overhead is high.`,
  },
  CS301_L3: {
    courseCode: 'CS301',
    title: 'Lecture 3: CPU Scheduling Algorithms',
    type: 'Lecture',
    fileFormat: 'TXT',
    filename: 'cs301_lecture3_cpu_scheduling.txt',
    extractedText: `Operating Systems - Lecture 3: CPU Scheduling

1. Basic Concepts
CPU scheduling determines which ready process in memory gets assigned to the CPU core. A process execution alternates between a CPU burst and an I/O burst. Scheduling can be non-preemptive (a process keeps the CPU until it terminates or blocks) or preemptive (the OS can interrupt a running process).

2. Scheduling Criteria
- CPU Utilization: Keep the CPU as busy as possible (typically 40% to 90%).
- Throughput: Number of processes completed per unit time.
- Turnaround Time: Total time from submission to completion of a process.
- Waiting Time: Total time a process spends waiting in the ready queue.
- Response Time: Time from submission of a request until the first response is produced.

3. Common Scheduling Algorithms
- First-Come, First-Served (FCFS): Non-preemptive queue; simple to implement but suffers from the Convoy Effect where short processes wait behind one long CPU-bound process.
- Shortest-Job-First (SJF): Selects the process with the smallest next CPU burst. Optimal for minimizing average waiting time, though exact burst lengths must be predicted via exponential averaging. Preemptive SJF is called Shortest-Remaining-Time-First (SRTF).
- Round Robin (RR): Designed for time-sharing systems. Each process gets a small fixed time quantum (q, typically 10-100 ms). If q is too large, RR behaves like FCFS; if q is too small, context-switch overhead dominates.
- Priority Scheduling: Each process is assigned a priority. Can cause starvation of low-priority processes, which is solved by Aging (gradually increasing priority of waiting processes).`,
  },
  CS201_L1: {
    courseCode: 'CS201',
    title: 'Lecture 1: Trees & Binary Search Trees',
    type: 'Lecture',
    fileFormat: 'TXT',
    filename: 'cs201_lecture1_bst.txt',
    extractedText: `Data Structures & Algorithms - Lecture 1: Binary Search Trees

1. Tree Terminology
A tree is a hierarchical non-linear data structure consisting of nodes connected by edges. The topmost node is the root. Nodes with no children are called leaf nodes. The depth of a node is the length of the path from the root to that node, and the height of a tree is the maximum depth among all nodes.

2. Binary Search Tree (BST) Property
A Binary Search Tree is a binary tree where for every node X:
- All keys in the left subtree of X are strictly less than X's key.
- All keys in the right subtree of X are strictly greater than X's key.
Because of this ordering property, an inorder traversal (Left, Root, Right) of a BST produces all keys in sorted ascending order.

3. Operations and Complexity
- Search, Insert, and Delete take O(h) time, where h is the height of the tree.
- In a balanced BST (such as an AVL tree or Red-Black tree), h = O(log n), guaranteeing O(log n) worst-case search, insertion, and deletion.
- In a skewed (unbalanced) BST created by inserting sorted keys sequentially, h = O(n), degrading performance to O(n) like a linked list.`,
  },
  CS202_L2: {
    courseCode: 'CS202',
    title: 'Lecture 2: Database Normalization',
    type: 'Lecture',
    fileFormat: 'TXT',
    filename: 'cs202_lecture2_normalization.txt',
    extractedText: `Database Management Systems - Lecture 2: Normalization

1. Why Normalize?
Normalization is the systematic process of decomposing tables to eliminate data redundancy and prevent update, insertion, and deletion anomalies.

2. Normal Forms
- First Normal Form (1NF): Every attribute must contain atomic (indivisible) values, and there are no repeating groups or arrays in a column.
- Second Normal Form (2NF): Must be in 1NF and every non-prime attribute must be fully functionally dependent on the entire primary key (no partial dependencies on part of a composite key).
- Third Normal Form (3NF): Must be in 2NF and have no transitive dependencies, meaning non-key attributes must depend only on the key and not on other non-key attributes.
- Boyce-Codd Normal Form (BCNF): A stricter version of 3NF where for every non-trivial functional dependency X -> Y, X must be a superkey.`,
  },
  CS401_L1: {
    courseCode: 'CS401',
    title: 'Lecture 1: Informed & Uninformed Search',
    type: 'Lecture',
    fileFormat: 'TXT',
    filename: 'cs401_lecture1_search.txt',
    extractedText: `Artificial Intelligence - Lecture 1: Search Algorithms

1. Problem-Solving Agents
An AI search problem is defined by an initial state, actions, transition model, goal test, and path cost. Search algorithms explore a state space graph to find a sequence of actions leading to a goal state.

2. Uninformed (Blind) Search
- Breadth-First Search (BFS): Expands the shallowest unexpanded node using a FIFO queue. Complete and optimal when step costs are equal, with O(b^d) time and space complexity.
- Depth-First Search (DFS): Expands the deepest node using a LIFO stack. Requires O(bm) linear space, but is not guaranteed to find the shortest path and can loop infinitely in cyclic graphs without visited tracking.

3. Informed (Heuristic) Search
- Greedy Best-First Search: Expands the node closest to the goal according to heuristic h(n). Fast, but neither optimal nor complete in general.
- A* Search: Evaluates nodes using f(n) = g(n) + h(n), where g(n) is the actual path cost so far and h(n) is the estimated cost to the goal. A* is optimal if h(n) is admissible (never overestimates the true cost) and consistent.`,
  },
  CS302_STUDENT_PENDING: {
    courseCode: 'CS302',
    title: 'Student Notes: TCP Congestion Control',
    type: 'Sheet',
    fileFormat: 'TXT',
    filename: 'cs302_student_tcp_notes.txt',
    uploadedByRole: 'Student',
    status: 'pending',
    isVerified: false,
    extractedText: `Computer Networks - Student Revision Sheet: TCP Congestion Control

1. Congestion Control Phases
- Slow Start: Congestion window (cwnd) starts small (1 MSS) and doubles every RTT until reaching the slow start threshold (ssthresh).
- Congestion Avoidance: Once cwnd reaches ssthresh, cwnd grows linearly by roughly 1 MSS per RTT to avoid network overload.
- Fast Retransmit & Fast Recovery: Receiving 3 duplicate ACKs triggers immediate retransmission of the lost segment without waiting for a timeout.`,
  },
};

async function seedData({ reset = true } = {}) {
  const uploadsDir = path.join(__dirname, '..', 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  if (!reset) {
    const existingCourses = await Course.countDocuments();
    if (existingCourses > 0) {
      return false;
    }
  }

  console.log('Seeding AI Study Platform database...');
  await Promise.all([
    User.deleteMany({}),
    Course.deleteMany({}),
    Enrollment.deleteMany({}),
    Material.deleteMany({}),
    SavedMaterial.deleteMany({}),
    Summary.deleteMany({}),
    Explanation.deleteMany({}),
    Assessment.deleteMany({}),
    Question.deleteMany({}),
    Attempt.deleteMany({}),
    Answer.deleteMany({}),
    WeakTopic.deleteMany({}),
    LectureChatMessage.deleteMany({}),
    VideoRecommendation.deleteMany({}),
  ]);

  const studentHash = await User.hashPassword('Student123!');
  const taHash = await User.hashPassword('Ta123456!');

  const [student, omar, salma, youssef, mariam, karim, ta] = await User.insertMany([
    {
      name: 'Zahraa Yasser',
      email: 'student@cs.edu',
      passwordHash: studentHash,
      role: 'Student',
      year: 3,
      department: 'Computer Science',
    },
    {
      name: 'Omar Hassan',
      email: 'omar@cs.edu',
      passwordHash: studentHash,
      role: 'Student',
      year: 3,
      department: 'Computer Science',
    },
    {
      name: 'Salma Adel',
      email: 'salma@cs.edu',
      passwordHash: studentHash,
      role: 'Student',
      year: 3,
      department: 'Computer Science',
    },
    {
      name: 'Youssef Tarek',
      email: 'youssef@cs.edu',
      passwordHash: studentHash,
      role: 'Student',
      year: 2,
      department: 'Computer Science',
    },
    {
      name: 'Mariam Nabil',
      email: 'mariam@cs.edu',
      passwordHash: studentHash,
      role: 'Student',
      year: 2,
      department: 'Computer Science',
    },
    {
      name: 'Karim Mostafa',
      email: 'karim@cs.edu',
      passwordHash: studentHash,
      role: 'Student',
      year: 4,
      department: 'Computer Science',
    },
    {
      name: 'Eng. Karim Ahmed',
      email: 'ta@cs.edu',
      passwordHash: taHash,
      role: 'TA',
      year: 4,
      department: 'Computer Science',
    },
  ]);

  const courses = await Course.insertMany(COURSES_SEED);
  const courseByCode = Object.fromEntries(courses.map((c) => [c.code, c]));

  // Enroll demo students in relevant courses
  await Enrollment.insertMany([
    { userId: student._id, courseId: courseByCode.CS301._id },
    { userId: student._id, courseId: courseByCode.CS302._id },
    { userId: omar._id, courseId: courseByCode.CS301._id },
    { userId: salma._id, courseId: courseByCode.CS301._id },
    { userId: youssef._id, courseId: courseByCode.CS201._id },
    { userId: youssef._id, courseId: courseByCode.CS202._id },
    { userId: mariam._id, courseId: courseByCode.CS201._id },
    { userId: mariam._id, courseId: courseByCode.CS202._id },
    { userId: karim._id, courseId: courseByCode.CS401._id },
  ]);

  const materialDocs = [];
  const materialKeys = Object.keys(MATERIALS_CONTENT);
  for (const key of materialKeys) {
    const item = MATERIALS_CONTENT[key];
    const filePath = path.join(uploadsDir, item.filename);
    fs.writeFileSync(filePath, item.extractedText, 'utf-8');

    const isStudentUpload = item.uploadedByRole === 'Student';
    const status = item.status || 'approved';
    const isVerified = item.isVerified !== undefined ? item.isVerified : status === 'approved';

    materialDocs.push({
      courseId: courseByCode[item.courseCode]._id,
      uploadedBy: isStudentUpload ? student._id : ta._id,
      title: item.title,
      type: item.type,
      fileFormat: item.fileFormat,
      fileUrl: `/uploads/${item.filename}`,
      extractedText: item.extractedText,
      status,
      isVerified,
      reviewedBy: status === 'approved' ? ta._id : null,
      reviewedAt: status === 'approved' ? new Date() : null,
      viewCount: status === 'approved' ? 12 : 0,
      aiUsageCount: status === 'approved' ? 4 : 0,
    });
  }

  const insertedMaterials = await Material.insertMany(materialDocs);
  const materialByKey = Object.fromEntries(materialKeys.map((k, idx) => [k, insertedMaterials[idx]]));

  // Bookmark & save sample AI summary + chat for default demo student (Zahraa)
  await SavedMaterial.insertMany([
    { userId: student._id, materialId: materialByKey.CS301_L5._id },
    { userId: student._id, materialId: materialByKey.CS301_L3._id },
  ]);

  await Summary.create({
    materialId: materialByKey.CS301_L5._id,
    userId: student._id,
    content:
      'Lecture 5 introduces deadlocks in Operating Systems, where blocked processes hold resources while waiting for resources held by other processes. A deadlock requires four Coffman conditions simultaneously (Mutual Exclusion, Hold and Wait, No Preemption, Circular Wait) and can be handled via Prevention, Avoidance (Banker’s Algorithm), Detection & Recovery, or the Ostrich Algorithm.',
    keyPoints: [
      'Deadlock occurs when a set of blocked processes each holds a resource and waits for another held in the set.',
      'Coffman Conditions: Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait must all hold simultaneously.',
      'In a single-instance Resource-Allocation Graph, a cycle is both necessary and sufficient for deadlock.',
      'Deadlock Avoidance uses Banker’s Algorithm to keep the system in a safe state.',
    ],
    isSaved: true,
    grounded: true,
    groundingScore: 0.94,
  });

  await LectureChatMessage.insertMany([
    {
      materialId: materialByKey.CS301_L5._id,
      userId: student._id,
      role: 'user',
      content: 'When does a cycle in a Resource-Allocation Graph guarantee a deadlock?',
    },
    {
      materialId: materialByKey.CS301_L5._id,
      userId: student._id,
      role: 'assistant',
      content:
        'A cycle guarantees a deadlock when each resource type has only a single instance. If resource types have multiple instances, a cycle is necessary but not sufficient for deadlock.',
      citations: [
        'If the graph contains a cycle and each resource type has only a single instance, then a deadlock has occurred.',
      ],
      grounded: true,
      groundingScore: 0.96,
    },
  ]);

  // Helper to seed realistic assessments, questions, attempts, answers, and weak topics
  async function seedStudentAssessment({
    user,
    course,
    material = null,
    type = 'Quiz',
    title,
    daysAgo = 1,
    questionSeeds,
  }) {
    const assessment = await Assessment.create({
      materialId: material?._id || null,
      courseId: course._id,
      createdBy: user._id,
      type,
      title,
      durationMinutes: type === 'Exam' ? 15 : null,
      createdAt: new Date(Date.now() - daysAgo * 86400000),
    });

    const createdQuestions = await Question.insertMany(
      questionSeeds.map((qs) => ({
        assessmentId: assessment._id,
        text: qs.text,
        type: qs.type || 'MCQ',
        options: qs.options || [],
        correctAnswer: qs.correctAnswer,
        explanation: qs.explanation || '',
        topic: qs.topic,
      }))
    );

    const correctCount = questionSeeds.filter((q) => q.studentIsCorrect).length;
    const score = Math.round((correctCount / createdQuestions.length) * 100);
    const submittedAt = new Date(Date.now() - daysAgo * 86400000 + 480000);

    const attempt = await Attempt.create({
      userId: user._id,
      assessmentId: assessment._id,
      score,
      totalQuestions: createdQuestions.length,
      correctCount,
      autoSubmitted: false,
      startedAt: new Date(submittedAt.getTime() - 420000),
      submittedAt,
    });

    const weakCounts = new Map();
    const answerDocs = createdQuestions.map((qDoc, idx) => {
      const qs = questionSeeds[idx];
      if (!qs.studentIsCorrect) {
        weakCounts.set(qDoc.topic, (weakCounts.get(qDoc.topic) || 0) + 1);
      }
      return {
        attemptId: attempt._id,
        questionId: qDoc._id,
        selectedAnswer: qs.studentAnswer,
        isCorrect: qs.studentIsCorrect,
        feedback: qs.studentIsCorrect
          ? qDoc.explanation || 'Correct!'
          : `${qDoc.explanation} Correct answer: ${qDoc.correctAnswer}`,
      };
    });

    await Answer.insertMany(answerDocs);

    if (weakCounts.size > 0) {
      await WeakTopic.insertMany(
        [...weakCounts.entries()].map(([topic, wrongCount]) => ({
          attemptId: attempt._id,
          userId: user._id,
          courseId: course._id,
          materialId: material?._id || null,
          topic,
          wrongCount,
        }))
      );
    }
  }

  const deadlocksQuestionsBase = (wrongTopicsSet) => [
    {
      text: 'Which condition states that resources cannot be forcibly taken away from a holding process?',
      type: 'MCQ',
      options: ['Mutual Exclusion', 'No Preemption', 'Hold and Wait', 'Circular Wait'],
      correctAnswer: 'No Preemption',
      explanation: 'No Preemption means a resource can only be released voluntarily by the process holding it.',
      topic: 'Coffman Conditions',
      studentIsCorrect: !wrongTopicsSet.has('Coffman Conditions'),
      studentAnswer: wrongTopicsSet.has('Coffman Conditions') ? 'Hold and Wait' : 'No Preemption',
    },
    {
      text: 'True or False: All four Coffman conditions must hold simultaneously for a deadlock to occur.',
      type: 'TF',
      options: ['True', 'False'],
      correctAnswer: 'True',
      explanation: 'Deadlock arises if and only if all four necessary conditions hold at the same time.',
      topic: 'Coffman Conditions',
      studentIsCorrect: !wrongTopicsSet.has('Coffman Conditions'),
      studentAnswer: wrongTopicsSet.has('Coffman Conditions') ? 'False' : 'True',
    },
    {
      text: "Which algorithm checks whether granting a resource request leaves the system in a safe state?",
      type: 'MCQ',
      options: ["Banker's Algorithm", 'Ostrich Algorithm', 'Round Robin', 'Wait-For Reduction'],
      correctAnswer: "Banker's Algorithm",
      explanation: "Deadlock Avoidance uses Banker's Algorithm to guarantee a safe completion sequence.",
      topic: "Banker's Algorithm & Deadlock Avoidance",
      studentIsCorrect: !wrongTopicsSet.has("Banker's Algorithm & Deadlock Avoidance"),
      studentAnswer: wrongTopicsSet.has("Banker's Algorithm & Deadlock Avoidance")
        ? 'Ostrich Algorithm'
        : "Banker's Algorithm",
    },
    {
      text: 'True or False: In a multi-instance Resource-Allocation Graph, a cycle guarantees deadlock.',
      type: 'TF',
      options: ['True', 'False'],
      correctAnswer: 'False',
      explanation: 'For multiple instances per resource type, a cycle is necessary but not sufficient.',
      topic: 'Resource-Allocation Graph',
      studentIsCorrect: !wrongTopicsSet.has('Resource-Allocation Graph'),
      studentAnswer: wrongTopicsSet.has('Resource-Allocation Graph') ? 'True' : 'False',
    },
    {
      text: 'Imposing a total ordering on all resource types prevents which Coffman condition?',
      type: 'MCQ',
      options: ['Circular Wait', 'Mutual Exclusion', 'Hold and Wait', 'No Preemption'],
      correctAnswer: 'Circular Wait',
      explanation: 'Total resource ordering ensures processes request resources in strictly increasing order.',
      topic: 'Coffman Conditions',
      studentIsCorrect: !wrongTopicsSet.has('Coffman Conditions-2'),
      studentAnswer: wrongTopicsSet.has('Coffman Conditions-2') ? 'Hold and Wait' : 'Circular Wait',
    },
  ];

  // Seed diverse attempts across students
  await seedStudentAssessment({
    user: salma,
    course: courseByCode.CS301,
    material: materialByKey.CS301_L5,
    type: 'Quiz',
    title: 'Quiz: Lecture 5: Deadlocks',
    daysAgo: 4,
    questionSeeds: deadlocksQuestionsBase(new Set()), // 100%
  });
  await seedStudentAssessment({
    user: salma,
    course: courseByCode.CS301,
    material: materialByKey.CS301_L3,
    type: 'Quiz',
    title: 'Quiz: Lecture 3: CPU Scheduling Algorithms',
    daysAgo: 3,
    questionSeeds: [
      {
        text: 'Which scheduling algorithm minimizes average waiting time for a given set of processes?',
        type: 'MCQ',
        options: ['SJF', 'FCFS', 'Round Robin', 'Priority'],
        correctAnswer: 'SJF',
        explanation: 'Shortest-Job-First is provably optimal for minimizing average waiting time.',
        topic: 'CPU Scheduling Algorithms',
        studentIsCorrect: true,
        studentAnswer: 'SJF',
      },
      {
        text: 'What technique solves starvation in Priority Scheduling?',
        type: 'MCQ',
        options: ['Aging', 'Paging', 'Thrashing', 'Spooling'],
        correctAnswer: 'Aging',
        explanation: 'Aging gradually increases the priority of waiting processes.',
        topic: 'CPU Scheduling Algorithms',
        studentIsCorrect: true,
        studentAnswer: 'Aging',
      },
      {
        text: 'True or False: Very small time quantum q in Round Robin increases context-switch overhead.',
        type: 'TF',
        options: ['True', 'False'],
        correctAnswer: 'True',
        explanation: 'Too small a quantum causes frequent context switches.',
        topic: 'Round Robin & Time Quantum',
        studentIsCorrect: true,
        studentAnswer: 'True',
      },
    ],
  });
  await seedStudentAssessment({
    user: salma,
    course: courseByCode.CS301,
    type: 'Exam',
    title: 'Practice Exam: CS301 — Operating Systems',
    daysAgo: 1,
    questionSeeds: [
      {
        text: 'Which effect occurs in FCFS when short processes wait behind one long CPU-bound process?',
        type: 'MCQ',
        options: ['Convoy Effect', 'Belady Anomaly', 'Starvation', 'Deadlock'],
        correctAnswer: 'Convoy Effect',
        explanation: 'FCFS suffers from the Convoy Effect.',
        topic: 'CPU Scheduling Algorithms',
        studentIsCorrect: true,
        studentAnswer: 'Convoy Effect',
      },
      {
        text: 'Which strategy ignores deadlocks assuming they are rare?',
        type: 'MCQ',
        options: ['Ostrich Algorithm', "Banker's Algorithm", 'Wait-For Graph', 'Preemption'],
        correctAnswer: 'Ostrich Algorithm',
        explanation: 'UNIX and Windows commonly use the Ostrich Algorithm.',
        topic: "Banker's Algorithm & Deadlock Avoidance",
        studentIsCorrect: false,
        studentAnswer: "Banker's Algorithm",
      },
      {
        text: 'True or False: Shortest-Remaining-Time-First (SRTF) is the preemptive version of SJF.',
        type: 'TF',
        options: ['True', 'False'],
        correctAnswer: 'True',
        explanation: 'SRTF preempts if a newly arrived job has a shorter remaining burst.',
        topic: 'CPU Scheduling Algorithms',
        studentIsCorrect: true,
        studentAnswer: 'True',
      },
      {
        text: 'Which Coffman condition holds when a process keeps allocated resources while requesting more?',
        type: 'MCQ',
        options: ['Hold and Wait', 'No Preemption', 'Mutual Exclusion', 'Circular Wait'],
        correctAnswer: 'Hold and Wait',
        explanation: 'Hold and Wait describes holding at least one resource while waiting for others.',
        topic: 'Coffman Conditions',
        studentIsCorrect: true,
        studentAnswer: 'Hold and Wait',
      },
    ],
  });

  // Zahraa (default demo student) - 80% Deadlocks, 67% CPU Scheduling, 75% Exam
  await seedStudentAssessment({
    user: student,
    course: courseByCode.CS301,
    material: materialByKey.CS301_L5,
    type: 'Quiz',
    title: 'Quiz: Lecture 5: Deadlocks',
    daysAgo: 3,
    questionSeeds: deadlocksQuestionsBase(new Set(["Banker's Algorithm & Deadlock Avoidance"])),
  });
  await seedStudentAssessment({
    user: student,
    course: courseByCode.CS301,
    material: materialByKey.CS301_L3,
    type: 'Quiz',
    title: 'Quiz: Lecture 3: CPU Scheduling Algorithms',
    daysAgo: 2,
    questionSeeds: [
      {
        text: 'Which scheduling algorithm suffers from the Convoy Effect?',
        type: 'MCQ',
        options: ['FCFS', 'SJF', 'SRTF', 'Round Robin'],
        correctAnswer: 'FCFS',
        explanation: 'FCFS lets long CPU bursts delay shorter jobs behind them.',
        topic: 'CPU Scheduling Algorithms',
        studentIsCorrect: true,
        studentAnswer: 'FCFS',
      },
      {
        text: 'If Round Robin time quantum q becomes very large, RR behaves like which algorithm?',
        type: 'MCQ',
        options: ['FCFS', 'SJF', 'Priority', 'Banker'],
        correctAnswer: 'FCFS',
        explanation: 'Large q means processes finish within one quantum, matching FCFS.',
        topic: 'Round Robin & Time Quantum',
        studentIsCorrect: false,
        studentAnswer: 'Priority',
      },
      {
        text: 'What solves starvation in Priority Scheduling?',
        type: 'MCQ',
        options: ['Aging', 'Swapping', 'Forking', 'Polling'],
        correctAnswer: 'Aging',
        explanation: 'Aging gradually boosts priority of waiting processes.',
        topic: 'CPU Scheduling Algorithms',
        studentIsCorrect: true,
        studentAnswer: 'Aging',
      },
    ],
  });
  await seedStudentAssessment({
    user: student,
    course: courseByCode.CS301,
    type: 'Exam',
    title: 'Practice Exam: CS301 — Operating Systems',
    daysAgo: 1,
    questionSeeds: [
      {
        text: 'A cycle in a single-instance Resource-Allocation Graph indicates:',
        type: 'MCQ',
        options: ['Guaranteed deadlock', 'No deadlock', 'Safe state', 'Aging'],
        correctAnswer: 'Guaranteed deadlock',
        explanation: 'Single-instance cycles are both necessary and sufficient for deadlock.',
        topic: 'Resource-Allocation Graph',
        studentIsCorrect: true,
        studentAnswer: 'Guaranteed deadlock',
      },
      {
        text: "Banker's Algorithm is used for:",
        type: 'MCQ',
        options: ['Deadlock Avoidance', 'Deadlock Detection', 'Ostrich Handling', 'CPU Burst Prediction'],
        correctAnswer: 'Deadlock Avoidance',
        explanation: "Banker's Algorithm avoids unsafe states before allocating resources.",
        topic: "Banker's Algorithm & Deadlock Avoidance",
        studentIsCorrect: false,
        studentAnswer: 'Deadlock Detection',
      },
      {
        text: 'Which scheduling criteria measures total time from submission to completion?',
        type: 'MCQ',
        options: ['Turnaround Time', 'Waiting Time', 'Response Time', 'Throughput'],
        correctAnswer: 'Turnaround Time',
        explanation: 'Turnaround Time = completion time - arrival time.',
        topic: 'Scheduling Criteria',
        studentIsCorrect: true,
        studentAnswer: 'Turnaround Time',
      },
      {
        text: 'True or False: Exponential averaging is used to predict next CPU burst length in SJF.',
        type: 'TF',
        options: ['True', 'False'],
        correctAnswer: 'True',
        explanation: 'SJF predicts future CPU bursts using exponential averaging of past bursts.',
        topic: 'CPU Scheduling Algorithms',
        studentIsCorrect: true,
        studentAnswer: 'True',
      },
    ],
  });

  // Omar Hassan (Year 3) - struggles with Coffman Conditions & Banker's Algorithm
  await seedStudentAssessment({
    user: omar,
    course: courseByCode.CS301,
    material: materialByKey.CS301_L5,
    type: 'Quiz',
    title: 'Quiz: Lecture 5: Deadlocks',
    daysAgo: 2,
    questionSeeds: deadlocksQuestionsBase(
      new Set(['Coffman Conditions', "Banker's Algorithm & Deadlock Avoidance"])
    ),
  });

  // Youssef & Mariam (Year 2 - CS201 & CS202)
  await seedStudentAssessment({
    user: youssef,
    course: courseByCode.CS201,
    material: materialByKey.CS201_L1,
    type: 'Quiz',
    title: 'Quiz: Lecture 1: Trees & Binary Search Trees',
    daysAgo: 3,
    questionSeeds: [
      {
        text: 'Which BST traversal visits all keys in sorted ascending order?',
        type: 'MCQ',
        options: ['Inorder', 'Preorder', 'Postorder', 'Level-order'],
        correctAnswer: 'Inorder',
        explanation: 'Inorder traversal (Left, Root, Right) outputs BST keys in sorted order.',
        topic: 'Binary Search Tree Traversal',
        studentIsCorrect: true,
        studentAnswer: 'Inorder',
      },
      {
        text: 'What is the worst-case search complexity of an unbalanced (skewed) BST?',
        type: 'MCQ',
        options: ['O(n)', 'O(log n)', 'O(1)', 'O(n log n)'],
        correctAnswer: 'O(n)',
        explanation: 'A skewed BST degrades into a linked list of height n.',
        topic: 'BST Complexity & Balancing',
        studentIsCorrect: true,
        studentAnswer: 'O(n)',
      },
      {
        text: 'In an AVL or Red-Black balanced BST, search takes:',
        type: 'MCQ',
        options: ['O(log n)', 'O(n)', 'O(n^2)', 'O(1)'],
        correctAnswer: 'O(log n)',
        explanation: 'Balanced BSTs keep height h = O(log n).',
        topic: 'BST Complexity & Balancing',
        studentIsCorrect: true,
        studentAnswer: 'O(log n)',
      },
    ],
  });
  await seedStudentAssessment({
    user: youssef,
    course: courseByCode.CS202,
    material: materialByKey.CS202_L2,
    type: 'Quiz',
    title: 'Quiz: Lecture 2: Database Normalization',
    daysAgo: 2,
    questionSeeds: [
      {
        text: 'Which normal form eliminates partial dependencies on a composite primary key?',
        type: 'MCQ',
        options: ['2NF', '1NF', '3NF', 'BCNF'],
        correctAnswer: '2NF',
        explanation: '2NF requires full functional dependency on the entire primary key.',
        topic: 'Database Normal Forms (2NF/3NF/BCNF)',
        studentIsCorrect: false,
        studentAnswer: '3NF',
      },
      {
        text: 'Transitive dependencies between non-key attributes are eliminated in:',
        type: 'MCQ',
        options: ['3NF', '1NF', '2NF', 'UNF'],
        correctAnswer: '3NF',
        explanation: '3NF removes transitive dependencies among non-prime attributes.',
        topic: 'Database Normal Forms (2NF/3NF/BCNF)',
        studentIsCorrect: true,
        studentAnswer: '3NF',
      },
      {
        text: 'True or False: 1NF requires every attribute to hold atomic (indivisible) values.',
        type: 'TF',
        options: ['True', 'False'],
        correctAnswer: 'True',
        explanation: '1NF forbids repeating groups and non-atomic attributes.',
        topic: 'First Normal Form (1NF)',
        studentIsCorrect: true,
        studentAnswer: 'True',
      },
    ],
  });

  await seedStudentAssessment({
    user: mariam,
    course: courseByCode.CS202,
    material: materialByKey.CS202_L2,
    type: 'Quiz',
    title: 'Quiz: Lecture 2: Database Normalization',
    daysAgo: 1,
    questionSeeds: [
      {
        text: 'In BCNF, for every non-trivial functional dependency X -> Y, X must be:',
        type: 'MCQ',
        options: ['A superkey', 'A foreign key', 'Atomic', 'Transitive'],
        correctAnswer: 'A superkey',
        explanation: 'BCNF requires the determinant X to be a superkey.',
        topic: 'Database Normal Forms (2NF/3NF/BCNF)',
        studentIsCorrect: false,
        studentAnswer: 'A foreign key',
      },
      {
        text: 'Eliminating partial dependencies achieves which normal form?',
        type: 'MCQ',
        options: ['2NF', '1NF', '3NF', 'BCNF'],
        correctAnswer: '2NF',
        explanation: '2NF removes partial dependencies.',
        topic: 'Database Normal Forms (2NF/3NF/BCNF)',
        studentIsCorrect: false,
        studentAnswer: '1NF',
      },
      {
        text: 'True or False: Normalization eliminates data redundancy and update anomalies.',
        type: 'TF',
        options: ['True', 'False'],
        correctAnswer: 'True',
        explanation: 'Normalization prevents insertion, update, and deletion anomalies.',
        topic: 'Database Normal Forms (2NF/3NF/BCNF)',
        studentIsCorrect: true,
        studentAnswer: 'True',
      },
    ],
  });

  // Karim Mostafa (Year 4 - CS401)
  await seedStudentAssessment({
    user: karim,
    course: courseByCode.CS401,
    material: materialByKey.CS401_L1,
    type: 'Quiz',
    title: 'Quiz: Lecture 1: Informed & Uninformed Search',
    daysAgo: 2,
    questionSeeds: [
      {
        text: 'A* search evaluates nodes using which evaluation function?',
        type: 'MCQ',
        options: ['f(n) = g(n) + h(n)', 'f(n) = h(n)', 'f(n) = g(n) - h(n)', 'f(n) = depth(n)'],
        correctAnswer: 'f(n) = g(n) + h(n)',
        explanation: 'A* combines actual cost g(n) and heuristic estimate h(n).',
        topic: 'Informed Search & A* Heuristics',
        studentIsCorrect: true,
        studentAnswer: 'f(n) = g(n) + h(n)',
      },
      {
        text: 'Which property must heuristic h(n) satisfy for A* tree search to be optimal?',
        type: 'MCQ',
        options: ['Admissible', 'Exponential', 'Non-deterministic', 'LIFO'],
        correctAnswer: 'Admissible',
        explanation: 'An admissible heuristic never overestimates the true cost to the goal.',
        topic: 'Informed Search & A* Heuristics',
        studentIsCorrect: false,
        studentAnswer: 'LIFO',
      },
      {
        text: 'True or False: BFS uses a FIFO queue and is optimal when step costs are equal.',
        type: 'TF',
        options: ['True', 'False'],
        correctAnswer: 'True',
        explanation: 'BFS expands shallowest nodes first via a FIFO queue.',
        topic: 'Uninformed Search (BFS & DFS)',
        studentIsCorrect: true,
        studentAnswer: 'True',
      },
    ],
  });

  console.log('Database seeded successfully!');
  console.log('Demo Student -> email: student@cs.edu | password: Student123!');
  console.log('More Students -> omar@cs.edu, salma@cs.edu, youssef@cs.edu, mariam@cs.edu, karim@cs.edu (password: Student123!)');
  console.log('Demo TA      -> email: ta@cs.edu      | password: Ta123456!');
  return true;
}

if (require.main === module) {
  connectDB()
    .then(() => seedData({ reset: true }))
    .then(() => connectDB.disconnectDB())
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    });
}

module.exports = { seedData };
