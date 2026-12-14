# Database Entity-Relationship Design

```mermaid
erDiagram
    Organization ||--o{ User : employs
    Organization ||--o{ Product : owns
    User ||--o{ ProductMembership : has
    Product ||--o{ ProductMembership : grants

    Product ||--o{ Dataset : ingests
    Dataset ||--o{ Feedback : contains
    Dataset ||--o{ ProductEvent : contains

    Product ||--o{ Feedback : collects
    Product ||--o{ FeedbackCluster : discovers
    FeedbackCluster ||--o{ ClusterFeedback : groups
    Feedback ||--o{ ClusterFeedback : belongs_to

    Product ||--o{ FunnelDefinition : defines
    Product ||--o{ ProductProblem : tracks
    ProductProblem ||--o{ ProblemEvidence : backed_by
    FeedbackCluster ||--o{ ProblemEvidence : supports

    ProductProblem ||--o{ FeatureOpportunity : motivates
    Product ||--o{ PrioritizationRun : executes
    PrioritizationRun ||--o{ PrioritizationScore : produces
    FeatureOpportunity ||--o{ PrioritizationScore : receives
    PrioritizationRun ||--o{ PrioritizationOverride : audited_by
    FeatureOpportunity ||--o{ PrioritizationOverride : overridden_in

    ProductProblem ||--o{ ProductDecision : leads_to
    FeatureOpportunity ||--o{ ProductDecision : selected_in
    ProductDecision ||--o{ DecisionAlternative : rejects
    ProductDecision ||--o{ Experiment : validates_with
    Experiment ||--o{ ExperimentResult : records
```
