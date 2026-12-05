// Exact closed policy for the sole additional protected-secret consumer.
export const DIAGNOSTIC_WORKFLOW = {
  name: "Share visibility diagnostic",
  on: {
    workflow_dispatch: {},
  },
  permissions: {},
  concurrency: {
    group: "real-acceptance-fixtures",
    "cancel-in-progress": false,
  },
  env: {
    DEV_UID: "1001",
    DEV_GID: "1001",
  },
  jobs: {
    "share-diagnostic": {
      "runs-on": "ubuntu-24.04",
      if: "github.repository == 'sstolz/kdrive-mcp-server' && github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'",
      environment: "real-acceptance",
      permissions: {
        contents: "read",
      },
      "timeout-minutes": 20,
      steps: [
        {
          uses: "actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683",
          with: {
            ref: "${{ github.sha }}",
            "persist-credentials": false,
            "fetch-depth": 0,
          },
        },
        {
          run: "make release-setup",
          "timeout-minutes": 6,
        },
        {
          run: "make build",
          "timeout-minutes": 2,
        },
        {
          run: "make share-diagnostic",
          "timeout-minutes": 15,
          env: {
            ACCEPTANCE_A_TOKEN: "${{ secrets.ACCEPTANCE_A_TOKEN }}",
            ACCEPTANCE_B_TOKEN: "${{ secrets.ACCEPTANCE_B_TOKEN }}",
          },
        },
        {
          uses: "actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02",
          if: "always()",
          with: {
            name: "share-diagnostic-${{ github.run_id }}-${{ github.run_attempt }}-${{ github.sha }}",
            path: "artifacts/share-diagnostic-${{ github.run_id }}-${{ github.run_attempt }}-${{ github.sha }}/summary.json",
            "retention-days": 30,
            "if-no-files-found": "error",
          },
        },
      ],
    },
  },
};
