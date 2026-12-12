// Normalize varied job titles without changing the original Notion properties.
export function roleCategory(value = ''){
  const s=(value||'').toLowerCase().replace(/[\s_\-]+/g,'');
  if(/보안|정보보호|개인정보보호|security|secops|devsecops/.test(s))return '보안·DevSecOps';
  if(/devops|sre|site reliability/.test(s))return 'DevOps·SRE';
  if(/technicalarchitect|solutionarchitect|solutionsarchitect|cloudsa|솔루션아키텍트|기술아키텍트|클라우드아키텍트|architect/.test(s)||/(^|[^a-z])sa([^a-z]|$)/.test(value.toLowerCase()))return 'SA & Technical Architect';
  if(/ai플랫폼|mlops|machinelearning|aiinfra|인공지능플랫폼/.test(s))return 'AI 플랫폼·MLOps';
  if(/cloud|클라우드|infra|인프라|platformengineer|플랫폼엔지니어/.test(s))return '클라우드 엔지니어·인프라';
  return '기타 직무';
}
// Count a broad duty group once per job, even when multiple detailed tags match.
const dutyGroups={
  '인프라 설계·구축':['인프라 설계','인프라 구축','클라우드 보안 아키텍처'],
  '인프라·시스템 운영':['인프라 운영','시스템 운영'],
  '자동화·CI/CD':['인프라 자동화','CI/CD 구축','CI/CD 표준화'],
  '모니터링·장애 대응':['모니터링','장애 대응'],
  '보안·컨설팅':['정보보호 컨설팅','DevSecOps 관리체계 구축','보안 솔루션 기술 지원'],
  'AI 플랫폼 운영':['AI 플랫폼 운영']
};
export function dutyCategories(duties){
  const result=new Set();
  for(const duty of duties||[]){
    const group=Object.keys(dutyGroups).find(name=>dutyGroups[name].includes(duty));
    result.add(group||'기타 업무');
  }
  return [...result];
}

const techCategories=[
  {name:'클라우드 플랫폼',match:['AWS','Azure','GCP','Google Cloud','Amazon Web Services']},
  {name:'컨테이너·오케스트레이션',match:['Docker','Kubernetes','K8s','EKS','ECS','Helm','OpenShift','Containerd']},
  {name:'IaC·자동화',match:['IaC','Infrastructure as Code','Terraform','Ansible','Pulumi','CloudFormation','CDK','AWS CDK']},
  {name:'버전 관리·CI/CD·GitOps',match:['Git','GitOps','CI/CD','CICD','Continuous Integration','Continuous Delivery','GitHub Actions','GitLab CI','Jenkins','ArgoCD','Argo CD','FluxCD','CodePipeline','CodeBuild','CodeDeploy']},
  {name:'모니터링·관측성',match:['Prometheus','Grafana','CloudWatch','OpenTelemetry','Datadog','ELK','Elastic Stack','Loki','Sentry']},
  {name:'OS·네트워크',match:['Linux','Network','네트워크','Nginx','TCP/IP','VPC','DNS']},
  {name:'프로그래밍',match:['Python','Go','Golang','Java','Bash','Shell','JavaScript','TypeScript','Node.js']},
  {name:'보안·IAM',match:['IAM','DevSecOps','Security','보안','Vault','WAF','Cognito']},
  {name:'데이터·AI 인프라',match:['RDS','PostgreSQL','Redis','MySQL','Kafka','Bedrock','SageMaker','MLOps','MongoDB']}
];
const techAliases={'k8s':'Kubernetes','kubernetes':'Kubernetes','argocd':'Argo CD','argocdgitops':'Argo CD','golang':'Go','googlecloud':'GCP','amazonwebservices':'AWS','awscdk':'AWS CDK','elasticstack':'ELK','nodejs':'Node.js'};
const techKey=s=>String(s||'').toLowerCase().replace(/[^a-z0-9가-힣]/g,'');
const techCategoryIndex=new Map(techCategories.flatMap(g=>g.match.map(t=>[techKey(t),g.name])));
export const normalizeTech=s=>techAliases[techKey(s)]||String(s).trim();

export const technologyCategory = name => techCategoryIndex.get(techKey(name)) || '기타 기술';
export { techCategories };
