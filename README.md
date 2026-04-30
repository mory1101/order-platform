# Cloud-Native Order Processing Platform

A production-style cloud engineering project that simulates how a real system accepts, queues, processes, and tracks orders in a resilient way.

This project is being built on Microsoft Azure using Kubernetes, Terraform, CI/CD pipelines, and a queue-based architecture.

The goal is not just to deploy an application, but to understand how systems behave under real-world conditions such as traffic spikes, failures, and asynchronous processing.

---

## 🎯 What This Project Demonstrates

- Designing a distributed system using asynchronous processing
- Decoupling services using a message queue
- Running containerized workloads on Kubernetes (AKS)
- Provisioning infrastructure using Terraform
- Building CI/CD pipelines for automated delivery
- Understanding system tradeoffs, failures, and operational behavior 

---

## 🧠 Problem Being Solved

In many systems, handling everything synchronously inside a request leads to:

- slow API responses  
- fragile systems under load  
- failures cascading across components  

This project addresses that by separating **order intake** from **order processing**.

The API responds quickly, while a worker service processes orders in the background using a queue.

---

## 🏗️ High-Level Architecture

The system consists of:

- **Order API**  
  Accepts incoming requests, validates them, stores initial data, and sends messages to a queue

- **Queue (Azure Service Bus)**  
  Buffers messages and decouples the API from backend processing

- **Order Worker**  
  Processes queued messages and updates order status

- **Database**  
  Stores order data and processing state

- **AKS (Azure Kubernetes Service)**  
  Hosts API and worker containers

- **ACR (Azure Container Registry)**  
  Stores Docker images

- **Azure DevOps Pipelines**  
  Automates build, push, and deployment

- **Terraform**  
  Provisions all cloud infrastructure

---

## 🔄 Request Flow

1. Client sends `POST /orders`
2. API validates request and creates an order record
3. API publishes a message to the queue
4. API returns a fast response (`202 Accepted`)
5. Worker consumes the message
6. Worker processes the order
7. Worker updates order status in the database

---

## ⚖️ Key Design Decisions

### Asynchronous Processing
Orders are processed via a queue instead of directly in the request path.

**Why:**
- improves responsiveness  
- handles traffic spikes  
- isolates failures  

---

### Kubernetes (AKS) over Simpler Hosting
Chosen to gain control over deployment behavior, scaling, and multi-service orchestration.

**Tradeoff:**
- increased complexity compared to App Service  

---

### Managed Queue (Service Bus)
Used instead of running a message broker inside Kubernetes.

**Why:**
- reduces operational overhead  
- provides durable messaging  

---

### Managed Database
Persistence is handled outside the cluster.

**Why:**
- avoids stateful workload complexity in Kubernetes  
- aligns with common cloud architecture patterns  

---

## 🧰 Technology Stack

- **Cloud:** Microsoft Azure  
- **Compute:** Azure Kubernetes Service (AKS)  
- **Containers:** Docker  
- **Registry:** Azure Container Registry (ACR)  
- **Infrastructure as Code:** Terraform  
- **Messaging:** Azure Service Bus  
- **Database:** PostgreSQL or Azure SQL  
- **CI/CD:** Azure DevOps Pipelines  
- **Observability:** Azure Monitor / Log Analytics  

---

## 📁 Repository Structure
order-platform/
├── services/
│ ├── order-api/
│ └── order-worker/
├── infra/
│ └── terraform/
├── k8s/
├── pipelines/
├── docs/
└── README.md


---

## 🚀 Current Status

- Repository created  
- Project defined and structured  
- Architecture documented  
- Public build started  

---

## 🧩 Next Steps

- Build API and worker services  
- Implement basic order flow  
- Containerize services with Docker  
- Provision infrastructure with Terraform  
- Deploy to AKS  
- Set up CI/CD pipelines  

---

## 📌 Notes

This project is being built in public as an engineering journal.

The focus is not just on successful outcomes, but also on:
- design decisions  
- tradeoffs  
- implementation challenges  
- debugging and operational insights  

---

## 🤝 Follow Along

Updates and progress will be shared as the system evolves.


