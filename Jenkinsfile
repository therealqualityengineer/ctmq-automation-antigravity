pipeline {
    agent any

    options {
        timestamps()
        ansiColor('xterm')
        timeout(time: 30, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    parameters {
        choice(
            name: 'ENVIRONMENT',
            choices: ['staging'],
            description: 'Target environment (maps to Jenkins Secret File credential: ctmq-<env>-env)'
        )
        choice(
            name: 'RUN_MODE',
            choices: ['By Tag', 'By Spec / Folder', 'All Tests'],
            description: 'Choose how to select tests to execute'
        )
        choice(
            name: 'TAG',
            choices: ['@smoke', '@auth', '@regression', '@orders', '@temps', '@clients', '@users', '@admin'],
            description: 'Playwright tag to run (used when RUN_MODE = By Tag)'
        )
        string(
            name: 'SPEC_PATH',
            defaultValue: 'tests/login.spec.ts',
            description: 'Spec file or folder path to run (used when RUN_MODE = By Spec / Folder, e.g., tests/login.spec.ts or tests/)'
        )
        choice(
            name: 'WORKERS',
            choices: ['2', '1', '4'],
            description: 'Number of parallel Playwright workers'
        )
        choice(
            name: 'RETRIES',
            choices: ['1', '0', '2'],
            description: 'Number of retries for failed tests'
        )
        booleanParam(
            name: 'HEADLESS',
            defaultValue: true,
            description: 'Run browser in headless mode (keep checked for CI)'
        )
    }

    environment {
        // Ensure Homebrew Node/npm binaries are discoverable by macOS Jenkins service
        PATH = "/opt/homebrew/bin:/usr/local/bin:${env.PATH}"
        CI = 'true'
        HEADLESS = "${params.HEADLESS}"
        WORKERS = "${params.WORKERS}"
        RETRIES = "${params.RETRIES}"
    }

    stages {
        stage('Build Info') {
            steps {
                sh '''
                    echo "=============================================="
                    echo " Environment : $ENVIRONMENT"
                    echo " Run Mode    : $RUN_MODE"
                    echo " Tag         : $TAG"
                    echo " Spec Path   : $SPEC_PATH"
                    echo " Workers     : $WORKERS | Retries: $RETRIES | Headless: $HEADLESS"
                    echo " Node        : $(node -v)"
                    echo " npm         : $(npm -v)"
                    echo "=============================================="
                '''
            }
        }

        stage('Install Dependencies') {
            steps {
                sh '''
                    npm ci
                    npx playwright install chromium
                '''
            }
        }

        stage('Staging Wake-Up Check') {
            steps {
                withCredentials([file(credentialsId: "ctmq-${params.ENVIRONMENT}-env", variable: 'ENV_FILE')]) {
                    sh 'npm run staging:check'
                }
            }
        }

        stage('Run Playwright Tests') {
            steps {
                withCredentials([file(credentialsId: "ctmq-${params.ENVIRONMENT}-env", variable: 'ENV_FILE')]) {
                    sh '''
                        rm -rf test-results playwright-report

                        if [ "$RUN_MODE" = "By Tag" ]; then
                            echo "▶ Running tests matching tag: $TAG"
                            npx playwright test --grep "$TAG"
                        elif [ "$RUN_MODE" = "By Spec / Folder" ]; then
                            echo "▶ Running spec/folder: $SPEC_PATH"
                            npx playwright test "$SPEC_PATH"
                        else
                            echo "▶ Running ALL tests"
                            npx playwright test
                        fi
                    '''
                }
            }
        }
    }

    post {
        always {
            junit allowEmptyResults: true, testResults: 'test-results/junit.xml'

            publishHTML(target: [
                allowMissing: true,
                alwaysLinkToLastBuild: true,
                keepAll: true,
                reportDir: 'playwright-report',
                reportFiles: 'index.html',
                reportName: 'Playwright HTML Report'
            ])

            archiveArtifacts artifacts: 'test-results/**/*', allowEmptyArchive: true
        }
        success {
            echo '✅ Playwright CI build PASSED!'
        }
        failure {
            echo '❌ Playwright CI build FAILED. Check JUnit results, Playwright HTML Report, and archived failure artifacts.'
        }
    }
}
