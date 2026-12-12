pipeline {
    agent any

    options {
        timestamps()
        ansiColor('xterm')
        timeout(time: 45, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    // Optional nightly schedule — uncomment on multibranch / scheduled CI jobs:
    // triggers {
    //     cron('H 2 * * *')
    // }

    parameters {
        choice(
            name: 'ENVIRONMENT',
            choices: ['staging'],
            description: 'Target environment (maps to Jenkins Secret File credential: ctmq-<env>-env)'
        )
        choice(
            name: 'RUN_MODE',
            choices: [
                'PR Impact (RAG Git-Diff + @smoke)',
                'By Tag',
                'By Spec / Folder',
                'By Test Name / Ticket (Grep)',
                'Nightly Full Regression',
                'All Tests'
            ],
            description: 'Smart test selection mode (PR Impact uses Knowledge Graph git-diff + @smoke/@critical)'
        )
        choice(
            name: 'TAG',
            choices: [
                'NONE',
                '@smoke',
                '@critical',
                '@regression',
                '@module:auth',
                '@module:orders',
                '@module:long-term',
                '@module:temps',
                '@module:clients',
                '@module:users',
                '@module:admin',
                '@module:certifications',
                '@module:reports',
                '@module:common'
            ],
            description: 'Playwright tag to run (use NONE when running PR Impact, Nightly, or full spec/folder)'
        )
        string(
            name: 'SPEC_PATH',
            defaultValue: '',
            description: 'Spec file(s) or folder path (used when RUN_MODE = By Spec / Folder, e.g., tests/auth/login.spec.ts or tests/orders/)'
        )
        string(
            name: 'TEST_FILTER',
            defaultValue: '',
            description: 'Playwright --grep filter: 1 test (TC-02), multiple tests (TC-01|TC-05), or ticket (@CTMQ-90). Works standalone or combined with SPEC_PATH.'
        )
        choice(
            name: 'SHARDS',
            choices: ['2', '1', '4'],
            description: 'Parallel duration-balanced LPT shards (SHARDS > 1 runs blob reports + unified merge-reports)'
        )
        choice(
            name: 'WORKERS',
            choices: ['2', '1', '4'],
            description: 'Playwright workers per shard'
        )
        choice(
            name: 'RETRIES',
            choices: ['1', '0', '2'],
            description: 'Number of retries for failed tests'
        )
        string(
            name: 'BASE_BRANCH',
            defaultValue: 'origin/main',
            description: 'Git base ref used by PR Impact RAG git-diff test selection'
        )
        booleanParam(
            name: 'USE_DOCKER',
            defaultValue: false,
            description: 'Run Playwright shards inside the Phase 9 Docker runtime (Dockerfile)'
        )
        booleanParam(
            name: 'SKIP_QUALITY_GATE',
            defaultValue: false,
            description: 'Bypass Stage 2 fail-closed quality gate (not recommended for PR builds)'
        )
        booleanParam(
            name: 'HEADLESS',
            defaultValue: true,
            description: 'Run browser in headless mode (keep checked for CI)'
        )
        booleanParam(
            name: 'NOTIFY_SLACK',
            defaultValue: true,
            description: 'Send build & triage summary to Slack if SLACK_WEBHOOK_URL is configured'
        )
    }

    environment {
        // Ensure Homebrew Node/npm binaries are discoverable by macOS Jenkins agents
        PATH = "/opt/homebrew/bin:/usr/local/bin:${env.PATH}"
        CI = 'true'
        TARGET_ENV = "${params.ENVIRONMENT ?: 'staging'}"
        HEADLESS = "${params.HEADLESS != null ? params.HEADLESS : true}"
        WORKERS = "${params.WORKERS ?: '2'}"
        RETRIES = "${params.RETRIES ?: '1'}"
        SHARDS = "${params.SHARDS ?: '2'}"
        USE_DOCKER = "${params.USE_DOCKER != null ? params.USE_DOCKER : false}"
        BASE_BRANCH = "${params.BASE_BRANCH ?: 'origin/main'}"
        NOTIFY_SLACK = "${params.NOTIFY_SLACK != null ? params.NOTIFY_SLACK : true}"
        PLAYWRIGHT_EXIT_CODE = '0'
    }

    stages {
        stage('1. Build Info & Dependencies') {
            steps {
                sh '''#!/usr/bin/env bash
                    set -euo pipefail
                    echo "=============================================================="
                    echo " CTMQ Antigravity CI Pipeline (Phase 10)"
                    echo " Environment : $TARGET_ENV | Docker: $USE_DOCKER"
                    echo " Run Mode    : ${RUN_MODE:-By Tag}"
                    echo " Tag         : ${TAG:-NONE} | Spec: ${SPEC_PATH:-<empty>} | Filter: ${TEST_FILTER:-<empty>}"
                    echo " Shards      : $SHARDS | Workers/Shard: $WORKERS | Retries: $RETRIES | Headless: $HEADLESS"
                    echo " Base Branch : $BASE_BRANCH"
                    echo " Node / npm  : $(node -v) / $(npm -v)"
                    echo "=============================================================="
                    npm ci --no-audit --no-fund
                    if [ "$USE_DOCKER" = "true" ]; then
                        docker build -t ctmq-playwright:ci .
                    else
                        npx playwright install chromium
                    fi
                '''
            }
        }

        stage('2. Fail-Closed Quality Gate (<30s)') {
            when {
                expression { return !params.SKIP_QUALITY_GATE }
            }
            steps {
                sh '''#!/usr/bin/env bash
                    set -euo pipefail
                    echo "🚦 Running TypeScript check + Mechanical Fail-Closed Gate (ctx:gate) + Self-Heal Diff Guard..."
                    npx tsc --noEmit --target es2022 --module commonjs --esModuleInterop --skipLibCheck \
                        api/index.ts utils/authStorage.ts utils/globalSetup.ts utils/telemetryReporter.ts \
                        tests/setup/auth.setup.ts playwright.config.ts merge.config.ts
                    npm run ctx:gate
                    npm run triage:check-diff
                '''
            }
        }

        stage('3. Staging Wake-Up, Auth Setup & Smart Test Selection') {
            steps {
                withCredentials([file(credentialsId: "ctmq-${env.TARGET_ENV}-env", variable: 'ENV_FILE')]) {
                    sh '''#!/usr/bin/env bash
                        set -euo pipefail
                        rm -rf reports blob-report test-results playwright-report playwright-merged-report .ci-shard-plan.json
                        mkdir -p reports blob-report .auth

                        echo "🌐 Checking Render + Neon staging readiness..."
                        npm run staging:check

                        echo "🔐 Generating worker-safe immutable .auth/admin.json..."
                        npm run auth:setup

                        echo "🎯 Building duration-balanced Smart CI Shard Plan..."
                        node scripts/ci/select-tests.js \
                            --mode "${RUN_MODE:-By Tag}" \
                            --tag "${TAG:-NONE}" \
                            --spec "${SPEC_PATH:-}" \
                            --filter "${TEST_FILTER:-}" \
                            --shards "${SHARDS:-1}" \
                            --base "${BASE_BRANCH:-origin/main}" \
                            --out .ci-shard-plan.json
                    '''
                }
            }
        }

        stage('4. Parallel Sharded Playwright Execution') {
            steps {
                script {
                    def shardCount = (params.SHARDS ?: '1').toInteger()
                    if (shardCount <= 1) {
                        withCredentials([file(credentialsId: "ctmq-${env.TARGET_ENV}-env", variable: 'ENV_FILE')]) {
                            def rc = sh(
                                returnStatus: true,
                                script: '''#!/usr/bin/env bash
                                    set -u
                                    node scripts/ci/run-shard.js --plan .ci-shard-plan.json --shard 1
                                '''
                            )
                            if (rc != 0) {
                                env.PLAYWRIGHT_EXIT_CODE = "${rc}"
                            }
                        }
                    } else {
                        def parallelBranches = [:]
                        def shardFailed = false
                        for (int i = 1; i <= shardCount; i++) {
                            def shardIdx = i
                            parallelBranches["Shard ${shardIdx}/${shardCount}"] = {
                                withCredentials([file(credentialsId: "ctmq-${env.TARGET_ENV}-env", variable: 'ENV_FILE')]) {
                                    def rc = sh(
                                        returnStatus: true,
                                        script: """#!/usr/bin/env bash
                                            set -u
                                            PW_BLOB_REPORT=true node scripts/ci/run-shard.js --plan .ci-shard-plan.json --shard ${shardIdx} --blob
                                        """
                                    )
                                    if (rc != 0) {
                                        shardFailed = true
                                        env.PLAYWRIGHT_EXIT_CODE = "${rc}"
                                        echo "⚠️  Shard ${shardIdx}/${shardCount} exited with status ${rc} (continuing so all blobs merge cleanly)."
                                    }
                                }
                            }
                        }
                        parallel parallelBranches
                        if (shardFailed) {
                            echo "⚠️  One or more shards reported test failures — proceeding to unified report merge & headless CI triage."
                        }
                    }
                }
            }
        }

        stage('5. Unified Blob Merge & Headless CI Triage') {
            steps {
                withCredentials([file(credentialsId: "ctmq-${env.TARGET_ENV}-env", variable: 'ENV_FILE')]) {
                    sh '''#!/usr/bin/env bash
                        set -euo pipefail
                        if [ "${SHARDS:-1}" -gt 1 ] && [ -d blob-report ] && [ -n "$(ls -A blob-report 2>/dev/null)" ]; then
                            echo "🧩 Merging parallel shard blob reports into unified Monocart + JUnit + HTML reports..."
                            npm run report:merge
                        fi

                        if [ -f reports/test-summary.json ]; then
                            echo "🔬 Running Headless CI Failure Triage (scripts/triage/analyze-failures.js)..."
                            npm run triage:analyze
                        else
                            echo "ℹ️  No reports/test-summary.json found — skipping triage analysis."
                        fi
                    '''
                }
                script {
                    if (env.PLAYWRIGHT_EXIT_CODE != '0') {
                        error("Playwright execution failed with exit code ${env.PLAYWRIGHT_EXIT_CODE}. Inspect Monocart Report and reports/triage-report.md.")
                    }
                }
            }
        }
    }

    // Safe Reporter Ordering: JUnit -> Monocart HTML -> Archive Artifacts -> Notifications
    post {
        always {
            junit allowEmptyResults: true, testResults: 'reports/junit.xml'

            publishHTML(target: [
                allowMissing: true,
                alwaysLinkToLastBuild: true,
                keepAll: true,
                reportDir: 'reports',
                reportFiles: 'index.html',
                reportName: 'Monocart Test Report'
            ])

            archiveArtifacts artifacts: 'reports/**/*,.ci-shard-plan.json', allowEmptyArchive: true

            sh '''#!/usr/bin/env bash
                set +e
                node scripts/ci/notify.js
                exit 0
            '''
        }
        success {
            echo '✅ Playwright CI build PASSED! Open Monocart Test Report or reports/test-summary.md in Build Artifacts.'
        }
        failure {
            echo '❌ Playwright CI build FAILED. Inspect Monocart Test Report, reports/test-summary.md, and reports/triage-report.md.'
        }
    }
}
