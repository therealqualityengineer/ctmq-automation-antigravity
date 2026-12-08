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
            choices: ['By Tag', 'By Spec / Folder', 'By Test Name / Ticket (Grep)', 'All Tests'],
            description: 'Choose how to select tests to execute'
        )
        choice(
            name: 'TAG',
            choices: ['NONE', '@smoke', '@regression', '@api'],
            description: 'Playwright tag to run (use NONE when running a full spec/folder without tag filtering)'
        )
        string(
            name: 'SPEC_PATH',
            defaultValue: '',
            description: 'Spec file(s) or folder path (used when RUN_MODE = By Spec / Folder, e.g., tests/auth/login.spec.ts or tests/temps/)'
        )
        string(
            name: 'TEST_FILTER',
            defaultValue: '',
            description: 'Playwright --grep filter: 1 test (TC-02), multiple tests (TC-01|TC-05), or ticket (@CTMQ-90 / CTMQ-90). Works standalone or combined with SPEC_PATH.'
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
        TARGET_ENV = "${params.ENVIRONMENT ?: 'staging'}"
        HEADLESS = "${params.HEADLESS != null ? params.HEADLESS : true}"
        WORKERS = "${params.WORKERS ?: '2'}"
        RETRIES = "${params.RETRIES ?: '1'}"
    }

    stages {
        stage('Build Info') {
            steps {
                sh '''#!/usr/bin/env bash
                    echo "=============================================="
                    echo " Environment : $TARGET_ENV"
                    echo " Run Mode    : ${RUN_MODE:-By Tag}"
                    echo " Tag         : ${TAG:-NONE}"
                    echo " Spec Path   : ${SPEC_PATH:-<empty>}"
                    echo " Test Filter : ${TEST_FILTER:-<empty>}"
                    echo " Workers     : $WORKERS | Retries: $RETRIES | Headless: $HEADLESS"
                    echo " Node        : $(node -v)"
                    echo " npm         : $(npm -v)"
                    echo "=============================================="
                '''
            }
        }

        stage('Install Dependencies') {
            steps {
                sh '''#!/usr/bin/env bash
                    set -euo pipefail
                    npm ci
                    npx playwright install chromium
                '''
            }
        }

        stage('Staging Wake-Up Check') {
            steps {
                withCredentials([file(credentialsId: "ctmq-${env.TARGET_ENV}-env", variable: 'ENV_FILE')]) {
                    sh 'npm run staging:check'
                }
            }
        }

        stage('Run Playwright Tests') {
            steps {
                withCredentials([file(credentialsId: "ctmq-${env.TARGET_ENV}-env", variable: 'ENV_FILE')]) {
                    sh '''#!/usr/bin/env bash
                        set -euo pipefail
                        rm -rf reports test-results playwright-report

                        RUN_MODE_VAL="${RUN_MODE:-By Tag}"
                        TAG_VAL="${TAG:-NONE}"
                        SPEC_VAL="$(echo "${SPEC_PATH:-}" | xargs)"
                        FILTER_VAL="$(echo "${TEST_FILTER:-}" | xargs)"

                        CMD=(npx playwright test)

                        case "$RUN_MODE_VAL" in
                            "By Tag")
                                if [ "$TAG_VAL" = "NONE" ] && [ -z "$FILTER_VAL" ]; then
                                    echo "❌ RUN_MODE is 'By Tag', but TAG is NONE and TEST_FILTER is empty."
                                    echo "   Select a TAG (@smoke, @regression, @api) or enter a TEST_FILTER."
                                    exit 1
                                fi
                                if [ "$TAG_VAL" != "NONE" ] && [ -n "$FILTER_VAL" ]; then
                                    CMD+=(--grep "(?=.*${TAG_VAL})(?=.*(${FILTER_VAL}))")
                                elif [ "$TAG_VAL" != "NONE" ]; then
                                    CMD+=(--grep "$TAG_VAL")
                                else
                                    CMD+=(--grep "$FILTER_VAL")
                                fi
                                ;;

                            "By Spec / Folder")
                                if [ -z "$SPEC_VAL" ]; then
                                    echo "❌ RUN_MODE is 'By Spec / Folder', please provide SPEC_PATH (e.g., tests/auth/login.spec.ts or tests/temps/)."
                                    exit 1
                                fi
                                read -r -a SPEC_ARGS <<< "$SPEC_VAL"
                                CMD+=("${SPEC_ARGS[@]}")

                                if [ "$TAG_VAL" != "NONE" ] && [ -n "$FILTER_VAL" ]; then
                                    CMD+=(--grep "(?=.*${TAG_VAL})(?=.*(${FILTER_VAL}))")
                                elif [ "$TAG_VAL" != "NONE" ]; then
                                    CMD+=(--grep "$TAG_VAL")
                                elif [ -n "$FILTER_VAL" ]; then
                                    CMD+=(--grep "$FILTER_VAL")
                                fi
                                ;;

                            "By Test Name / Ticket (Grep)")
                                if [ -z "$FILTER_VAL" ]; then
                                    echo "❌ RUN_MODE is 'By Test Name / Ticket (Grep)', please provide TEST_FILTER (e.g., TC-02, TC-01|TC-05, or @CTMQ-90)."
                                    exit 1
                                fi
                                if [ -n "$SPEC_VAL" ]; then
                                    read -r -a SPEC_ARGS <<< "$SPEC_VAL"
                                    CMD+=("${SPEC_ARGS[@]}")
                                fi
                                CMD+=(--grep "$FILTER_VAL")
                                ;;

                            "All Tests")
                                echo "▶ Running full test suite"
                                ;;

                            *)
                                echo "❌ Unknown RUN_MODE: $RUN_MODE_VAL"
                                exit 1
                                ;;
                        esac

                        echo "▶ Executing: ${CMD[*]}"
                        "${CMD[@]}"
                    '''
                }
            }
        }
    }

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

            archiveArtifacts artifacts: 'reports/**/*', allowEmptyArchive: true
        }
        success {
            echo '✅ Playwright CI build PASSED! Open Monocart Test Report or reports/test-summary.md in Build Artifacts.'
        }
        failure {
            echo '❌ Playwright CI build FAILED. Check Monocart Test Report and archived reports/test-summary.md for failure root causes and evidence.'
        }
    }
}
