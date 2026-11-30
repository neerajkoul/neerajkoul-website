export const site = {
  name: 'Neeraj Koul',
  domain: 'https://neerajkoul.com',
  role: 'Systems Engineer',
  email: '', // Add a public contact address before launch.
  linkedin: 'https://www.linkedin.com/in/neerajkoul/',
  github: 'https://github.com/neerajkoul',
  description:
    'Independent writing on systems engineering, distributed systems, infrastructure and performance.',
};

export const categories = [
  { title: "Systems & Performance", slug: "systems-performance", description: "The machinery beneath software: operating systems, processors, memory, networking, runtime behaviour and performance under load.", topics: ["CPU & scheduling", "Memory & runtime", "Networking", "Performance engineering"] },
  { title: "Data & Storage Systems", slug: "data-storage-systems", description: "Databases, storage media, data access patterns and the physical systems that preserve and move data.", topics: ["Databases", "Storage media", "Indexes & access patterns", "Data movement"] },
  { title: "Distributed Systems & Architecture", slug: "distributed-systems-architecture", description: "How software behaves across processes and machines: coordination, replication, failure, boundaries and architecture.", topics: ["Consistency & replication", "Failure modes", "Service boundaries", "System architecture"] },
  { title: "AI Systems & Infrastructure", slug: "ai-systems-infrastructure", description: "The mechanics and infrastructure of models, inference, agents and AI-assisted software development.", topics: ["Inference", "Agent systems", "Model serving", "AI-assisted engineering"] },
  { title: "Software Economics", slug: "software-economics", description: "The relationship between engineering choices, infrastructure cost, utilisation, latency and operational effort.", topics: ["Cloud economics", "Cost per request", "Capacity & utilisation", "Operational cost"] },
  { title: "Engineering Judgement", slug: "engineering-judgement", description: "Choosing the right problem, abstraction and level of complexity - and knowing what not to build.", topics: ["Abstraction", "Trade-offs", "Simplicity", "Technical decision-making"] },
  { title: "Engineering Teams & Culture", slug: "engineering-teams-culture", description: "The people, incentives, hiring practices and organisational conditions that shape engineering work.", topics: ["Hiring", "Leadership", "Culture", "Engineering careers"] }
];

export const career = [
  { company: 'Sarvam', area: 'AI systems and agent infrastructure', note: 'Working on the infrastructure and execution layers behind production AI applications.' },
  { company: 'Goibibo / Ibibo', area: 'Internet-scale travel systems', note: 'Worked across large-scale travel systems, search, routing and pricing problems.' },
  { company: 'OpenStack contribution', area: 'Cloud infrastructure', note: 'Worked on the integration layer connecting OpenStack to hypervisors, primarily VMware.' },
  { company: 'Citrix', area: 'Virtualisation', note: 'Worked on the XenServer team and the systems around virtualised workloads.' },
  { company: 'VmLogix', area: 'Visualisation and virtualisation', note: 'Worked at a startup later acquired by Citrix.' },
  { company: 'Flipkart', area: 'E-commerce technology', note: 'Engineering experience in e-commerce.' },
  { company: 'Philips', area: 'Software engineering', note: 'An early chapter in a career spanning several layers of the computing stack.' },
];
