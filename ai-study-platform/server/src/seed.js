require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Course = require('./models/Course');
const Enrollment = require('./models/Enrollment');
const Material = require('./models/Material');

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
  ]);

  const studentHash = await User.hashPassword('Student123!');
  const taHash = await User.hashPassword('Ta123456!');

  const [student, ta] = await User.insertMany([
    {
      name: 'Zahraa Yasser',
      email: 'student@cs.edu',
      passwordHash: studentHash,
      role: 'Student',
      year: 3,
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

  // Enroll default student in Year 3 courses
  await Enrollment.insertMany([
    { userId: student._id, courseId: courseByCode.CS301._id },
    { userId: student._id, courseId: courseByCode.CS302._id },
  ]);

  const materialDocs = [];
  for (const key of Object.keys(MATERIALS_CONTENT)) {
    const item = MATERIALS_CONTENT[key];
    const filePath = path.join(uploadsDir, item.filename);
    fs.writeFileSync(filePath, item.extractedText, 'utf-8');

    materialDocs.push({
      courseId: courseByCode[item.courseCode]._id,
      uploadedBy: ta._id,
      title: item.title,
      type: item.type,
      fileFormat: item.fileFormat,
      fileUrl: `/uploads/${item.filename}`,
      extractedText: item.extractedText,
    });
  }

  await Material.insertMany(materialDocs);

  console.log('Database seeded successfully!');
  console.log('Demo Student -> email: student@cs.edu | password: Student123!');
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
