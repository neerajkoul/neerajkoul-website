export const site = {
  name: 'Neeraj Koul',
  domain: 'https://neerajkoul.com',
  role: 'Systems Engineer',
  email: '', // Add a public contact address before launch.
  linkedin: '', // Add the canonical LinkedIn profile URL before launch.
  github: 'https://github.com/neerajkoul',
  description:
    'Independent writing on systems engineering, distributed systems, infrastructure and performance.',
};

export const categories = [
  {
    title: 'The Physics of Computing',
    slug: 'physics-of-computing',
    description: 'The machinery beneath software: processors, memory, storage, networks and operating systems.',
    topics: ['CPU scheduling', 'Memory hierarchies', 'Storage physics', 'Networking', 'Virtualisation'],
  },
  {
    title: 'Distributed Systems',
    slug: 'distributed-systems',
    description: 'Consistency, coordination, replication, failure and the trade-offs of spanning machines.',
    topics: ['Consistency', 'Failure detection', 'Queues', 'Replication', 'Partitioning'],
  },
  {
    title: 'The Economics of Software',
    slug: 'economics-of-software',
    description: 'The cost of architectural decisions, capacity, utilisation and operational complexity.',
    topics: ['Cloud economics', 'Caching', 'Capacity planning', 'Performance cost'],
  },
  {
    title: 'AI Infrastructure',
    slug: 'ai-infrastructure',
    description: 'The systems behind inference, GPUs, model serving and agent execution.',
    topics: ['Inference serving', 'GPU utilisation', 'KV cache', 'Agent runtimes'],
  },
  {
    title: 'Engineering Judgement',
    slug: 'engineering-judgement',
    description: 'The decisions, constraints and trade-offs that distinguish engineering from implementation.',
    topics: ['Abstraction', 'Complexity', 'Code review', 'Technical debt'],
  },
  {
    title: 'Engineering Organisations',
    slug: 'engineering-organisations',
    description: 'How incentives, authority, hiring and culture shape the systems teams build.',
    topics: ['Technical leadership', 'Hiring', 'Ownership', 'Engineering culture'],
  },
];

export const career = [
  { company: 'Sarvam', area: 'AI systems and agent infrastructure', note: 'Working on the infrastructure and execution layers behind production AI applications.' },
  { company: 'Goibibo / Ibibo', area: 'Internet-scale travel systems', note: 'Worked across large-scale travel systems, search, routing and pricing problems.' },
  { company: 'OpenStack work', area: 'Cloud infrastructure', note: 'Built infrastructure layers interacting with hypervisors, with a focus on VMware.' },
  { company: 'Citrix', area: 'Virtualisation', note: 'Worked on the XenServer team and the systems around virtualised workloads.' },
  { company: 'VmLogix', area: 'Visualisation and virtualisation', note: 'Worked at a startup later acquired by Citrix.' },
  { company: 'Philips', area: 'Software engineering', note: 'An early chapter in a career spanning several layers of the computing stack.' },
];

export const projects = [
  {
    title: 'Multimodal travel routing',
    context: 'Goibibo / travel technology',
    summary: 'A routing and pricing problem across dependent travel legs, balancing journey time and price while meeting tight latency constraints.',
    themes: ['Graph algorithms', 'Optimisation', 'In-memory systems', 'Latency'],
    status: 'Case study to be expanded',
  },
  {
    title: 'Large-scale travel search systems',
    context: 'Goibibo / travel technology',
    summary: 'Engineering work around search, data modelling and serving systems under demanding query volume and latency requirements.',
    themes: ['Distributed data', 'Search', 'Data modelling', 'Performance'],
    status: 'Case study to be expanded',
  },
  {
    title: 'Virtualisation and cloud infrastructure',
    context: 'VmLogix, Citrix and OpenStack',
    summary: 'Work across hypervisors, virtualised infrastructure and cloud integration layers.',
    themes: ['Hypervisors', 'Virtualisation', 'Cloud infrastructure'],
    status: 'Case study to be expanded',
  },
];
