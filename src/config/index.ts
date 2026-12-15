export interface DatabaseConfig {
    type: 'mysql' | 'postgres'
    database: string
    username?: string
    password?: string
    host?: string
    port?: number
    logging?: boolean
    schema?: string
    synchronize?: boolean
}

export interface AppRuntimeConfig {
    env: string
    port: number
    corsAllowedOrigins?: string[]
    trustProxy?: boolean | number | string
}

export interface MailRuntimeConfig {
    host?: string
    port?: number
    secure?: boolean
    from?: string
    replyTo?: string
}

export interface SecretsRuntimeConfig {
    file?: string
    passwordFile?: string
}

export interface AuthRuntimeConfig {
    accessTtlMs: number
    refreshTtlMs: number
    challengeTtlMs: number
    cookieSameSite?: 'lax' | 'strict' | 'none'
    cookieSecure?: boolean
    refreshCookieName?: string
}

export interface VaultRuntimeConfig {
    audience?: string
    tokenTtlMs?: number
}

export interface IdempotencyRuntimeConfig {
    responseRetentionDays?: number
    successRetentionDays?: number
    failureRetentionDays?: number
    pendingTimeoutMs?: number
    cleanupIntervalMs?: number
}

export interface UcanRuntimeConfig {
    aud: string
    with?: string
    can?: string
    routePolicyEnabled?: boolean
    strictRoutePolicy?: boolean
}

export type UcanIssuerMode = 'verify' | 'issue' | 'hybrid'

export interface UcanIssuerCapabilityConfig {
    with: string
    can: string
}

export interface UcanIssuerRuntimeConfig {
    enabled?: boolean
    mode?: UcanIssuerMode
    sessionTtlMs?: number
    tokenTtlMs?: number
    defaultAudience?: string
    defaultCapabilities?: UcanIssuerCapabilityConfig[]
    allowedAudiences?: string[]
    allowedCapabilitiesByAudience?: Record<string, UcanIssuerCapabilityConfig[]>
}

export interface IdentityPasskeyRuntimeConfig {
    enabled?: boolean
    rpId?: string
    rpName?: string
    origin?: string
    timeoutMs?: number
    challengeTtlMs?: number
}

export interface IdentityTotpRuntimeConfig {
    issuerName?: string
}

export interface IdentitySessionRuntimeConfig {
    refreshTtlMs?: number
}

export interface IdentityRuntimeConfig {
    publicBaseUrl?: string
    webauthn?: IdentityPasskeyRuntimeConfig
    totp?: IdentityTotpRuntimeConfig
    session?: IdentitySessionRuntimeConfig
}

export interface IdentityIssuerRuntimeConfig {
    enabled?: boolean
    usernameNamespace?: string
}

export interface AuditRuntimeConfig {
    approvers?: string[]
    requiredApprovals?: number
}

export interface MpcRuntimeConfig {
    messageRetentionDays?: number
    auditRetentionDays?: number
    cleanupIntervalMs?: number
    ucanWith?: string
    ucanCan?: string
}

export interface NotificationRuntimeConfig {
    webhookDeliveryEnabled?: boolean
    webhookDeliveryIntervalMs?: number
    webhookDeliveryBatchSize?: number
    webhookDeliveryTimeoutMs?: number
    webhookClaimTimeoutMs?: number
    webhookMaxAttempts?: number
    webhookRetryBaseDelayMs?: number
    webhookRetryMaxDelayMs?: number
    emailDeliveryEnabled?: boolean
    emailDeliveryIntervalMs?: number
    emailDeliveryBatchSize?: number
    emailClaimTimeoutMs?: number
    emailMaxAttempts?: number
    emailRetryBaseDelayMs?: number
    emailRetryMaxDelayMs?: number
    dingtalkDeliveryEnabled?: boolean
    dingtalkDeliveryIntervalMs?: number
    dingtalkDeliveryBatchSize?: number
    dingtalkDeliveryTimeoutMs?: number
    dingtalkClaimTimeoutMs?: number
    dingtalkMaxAttempts?: number
    dingtalkRetryBaseDelayMs?: number
    dingtalkRetryMaxDelayMs?: number
    feishuDeliveryEnabled?: boolean
    feishuDeliveryIntervalMs?: number
    feishuDeliveryBatchSize?: number
    feishuDeliveryTimeoutMs?: number
    feishuClaimTimeoutMs?: number
    feishuMaxAttempts?: number
    feishuRetryBaseDelayMs?: number
    feishuRetryMaxDelayMs?: number
}

export interface PaymentWechatRuntimeConfig {
    enabled?: boolean
    apiBaseUrl?: string
    allowedApiHosts?: string[]
    notifyUrl?: string
    tradeType?: 'NATIVE' | 'MWEB'
    timeoutMs?: number
}

export interface PaymentMerchantRuntimeConfig {
    enabled?: boolean
    secretEnv?: string
    callbackUrl?: string
    provider?: string
}

export interface PaymentRuntimeConfig {
    enabled?: boolean
    provider?: string
    allowMockProvider?: boolean
    merchants?: Record<string, PaymentMerchantRuntimeConfig>
    signatureWindowMs?: number
    webhookTimeoutMs?: number
    webhookIntervalMs?: number
    webhookClaimTimeoutMs?: number
    webhookMaxAttempts?: number
    webhookRetryBaseDelayMs?: number
    webhookRetryMaxDelayMs?: number
    wechat?: PaymentWechatRuntimeConfig
}

export interface RedisRuntimeConfig {
    enabled?: boolean
    host?: string
    port?: number
    username?: string
    db?: number
    keyPrefix?: string
    channel?: string
    pusherChannel?: string
    notificationChannel?: string
    tls?: boolean
    instanceId?: string
    streamEnabled?: boolean
    streamOnly?: boolean
    streamKeyPrefix?: string
    streamMaxLen?: number
    streamApprox?: boolean
}

export interface ProjectAdapterRuntimeConfig {
    defaultInstanceId?: string
    requestTimeoutMs?: number
}

export interface AppStorePublisherKeyConfig {
    owner: string
    publicKey: string
}

export interface AppStoreReleaseRuntimeConfig {
    artifactDir?: string
    maxBundleBytes?: number
    publisherKeys?: Record<string, AppStorePublisherKeyConfig>
}

export interface AppStoreAgentInstanceConfig {
    tokenSha256: string
    leaseSeconds?: number
}

export interface AppStoreAgentRuntimeConfig {
    instances?: Record<string, AppStoreAgentInstanceConfig>
}
