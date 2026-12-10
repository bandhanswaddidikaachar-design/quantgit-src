// Copyright 2026 The Gitea Authors. All rights reserved.
// Copyright 2026 The QuantGit Authors.
// SPDX-License-Identifier: MIT

package integration

import (
	"net/http"
	"strconv"
	"testing"

	issues_model "gitea.dev/models/issues"
	"gitea.dev/models/organization"
	"gitea.dev/models/perm"
	repo_model "gitea.dev/models/repo"
	"gitea.dev/models/unittest"
	user_model "gitea.dev/models/user"
	webhook_model "gitea.dev/models/webhook"
	webhook_module "gitea.dev/modules/webhook"
	org_service "gitea.dev/services/org"
	repo_service "gitea.dev/services/repository"
	"gitea.dev/tests"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// quantCodeBotLogin must match $botLogin in templates/repo/issue/sidebar/quant_code.tmpl.
const quantCodeBotLogin = "quant-bot"

func createQuantCodeBot(t *testing.T) *user_model.User {
	bot := &user_model.User{Name: quantCodeBotLogin, Email: "quant-bot@example.com", Type: user_model.UserTypeBot}
	require.NoError(t, user_model.CreateUser(t.Context(), bot, &user_model.Meta{}))
	bot.IsActive = true
	require.NoError(t, user_model.UpdateUserCols(t.Context(), bot, "is_active"))
	return bot
}

func quantCodePage(t *testing.T, session *TestSession, url string) *HTMLDoc {
	req := NewRequest(t, "GET", url)
	if session == nil {
		return NewHTMLParser(t, MakeRequest(t, req, http.StatusOK).Body)
	}
	return NewHTMLParser(t, session.MakeRequest(t, req, http.StatusOK).Body)
}

func quantCodeHasForm(doc *HTMLDoc) bool {
	return doc.doc.Find(".quant-code-sidebar .quant-code-assign-form").Length() == 1
}

func quantCodeState(doc *HTMLDoc) string {
	state, _ := doc.doc.Find(".quant-code-sidebar [data-quant-code-state]").Attr("data-quant-code-state")
	return state
}

func postQuantCodeAssignee(t *testing.T, session *TestSession, repoLink string, issueID, botID int64, action string) {
	req := NewRequestWithValues(t, "POST", repoLink+"/issues/assignee?issue_ids="+strconv.FormatInt(issueID, 10), map[string]string{
		"id":     strconv.FormatInt(botID, 10),
		"action": action,
	})
	session.MakeRequest(t, req, http.StatusOK)
}

func TestIssueQuantCodeSidebar(t *testing.T) {
	defer tests.PrepareTestEnv(t)()
	ctx := t.Context()

	bot := createQuantCodeBot(t)
	repo1 := unittest.AssertExistsAndLoadBean(t, &repo_model.Repository{ID: 1})
	owner := unittest.AssertExistsAndLoadBean(t, &user_model.User{ID: 2})
	require.NoError(t, repo_service.AddOrUpdateCollaborator(ctx, repo1, bot, perm.AccessModeWrite))

	ownerSession := loginUser(t, "user2")

	t.Run("Visibility", func(t *testing.T) {
		doc := quantCodePage(t, ownerSession, "/user2/repo1/issues/1")
		require.True(t, quantCodeHasForm(doc), "writer should see the assign button on an open issue")
		action, _ := doc.doc.Find(".quant-code-assign-form input[name=action]").Attr("value")
		assert.Equal(t, "attach", action)
		id, _ := doc.doc.Find(".quant-code-assign-form input[name=id]").Attr("value")
		assert.Equal(t, strconv.FormatInt(bot.ID, 10), id)

		// non-collaborator (no write access) and anonymous visitors never see the control
		assert.Zero(t, quantCodePage(t, loginUser(t, "user4"), "/user2/repo1/issues/1").doc.Find(".quant-code-sidebar").Length())
		assert.Zero(t, quantCodePage(t, nil, "/user2/repo1/issues/1").doc.Find(".quant-code-sidebar").Length())

		// open pull request shows it
		assert.True(t, quantCodeHasForm(quantCodePage(t, ownerSession, "/user2/repo1/pulls/2")))

		// closed issue hides the whole block
		assert.Zero(t, quantCodePage(t, ownerSession, "/user2/repo1/issues/4").doc.Find(".quant-code-sidebar").Length())
	})

	t.Run("Locked", func(t *testing.T) {
		// pull_request.yml id 5 -> issue_id 11, head/base repo 1, open. (Fixture id 3 is a
		// cross-repo PR, head 11 -> base 10, so it never resolved under /user2/repo1.)
		issue := unittest.AssertExistsAndLoadBean(t, &issues_model.Issue{ID: 11})
		require.NoError(t, issue.LoadRepo(ctx))
		require.NoError(t, issues_model.LockIssue(ctx, &issues_model.IssueLockOptions{Doer: owner, Issue: issue}))

		// The assign form is hidden on a locked page.
		assert.False(t, quantCodeHasForm(quantCodePage(t, ownerSession, "/user2/repo1/pulls/5")))

		// And when the bot is still assigned, the whole status block is hidden too.
		_, _, err := issues_model.ToggleIssueAssignee(ctx, issue, owner, bot.ID)
		require.NoError(t, err)
		doc := quantCodePage(t, ownerSession, "/user2/repo1/pulls/5")
		assert.Zero(t, doc.doc.Find(".quant-code-sidebar").Length(), "locked issue must not render the status block")
	})

	t.Run("AttachIsIdempotent", func(t *testing.T) {
		issue := unittest.AssertExistsAndLoadBean(t, &issues_model.Issue{ID: 1})
		assigneeComments := &issues_model.Comment{IssueID: issue.ID, Type: issues_model.CommentTypeAssignees, AssigneeID: bot.ID}

		// Register an active repo webhook so the issue_assign event leaves a HookTask row.
		hook := &webhook_model.Webhook{
			RepoID:      repo1.ID,
			URL:         "http://localhost/quant-code-test-webhook",
			ContentType: webhook_model.ContentTypeJSON,
			Events:      `{"push_only":false,"send_everything":true,"choose_events":false,"events":{"issue_assign":true}}`,
			IsActive:    true,
		}
		require.NoError(t, webhook_model.CreateWebhook(ctx, hook))

		postQuantCodeAssignee(t, ownerSession, "/user2/repo1", issue.ID, bot.ID, "attach")
		postQuantCodeAssignee(t, ownerSession, "/user2/repo1", issue.ID, bot.ID, "attach")
		assigned, err := issues_model.IsUserAssignedToIssue(ctx, issue, bot.ID)
		require.NoError(t, err)
		assert.True(t, assigned, "a second attach must not unassign")
		assert.Equal(t, 1, unittest.GetCount(t, assigneeComments), "a second attach must not add an assignee comment")

		// The assign POST enqueues an issue_assign hook task; the second idempotent
		// attach must not enqueue a second one.
		unittest.AssertExistsAndLoadBean(t, &webhook_model.HookTask{HookID: hook.ID, EventType: webhook_module.HookEventIssueAssign})
		assert.Equal(t, 1, unittest.GetCount(t, &webhook_model.HookTask{HookID: hook.ID, EventType: webhook_module.HookEventIssueAssign}), "one attach must enqueue exactly one issue_assign hook task")

		doc := quantCodePage(t, ownerSession, "/user2/repo1/issues/1")
		assert.False(t, quantCodeHasForm(doc))
		assert.Equal(t, "assigned", quantCodeState(doc))

		// status follows the dispatcher labels, failed wins over running
		running := &issues_model.Label{RepoID: repo1.ID, Name: "quant-code:running", Color: "#0075ca"}
		require.NoError(t, issues_model.NewLabel(ctx, running))
		require.NoError(t, issues_model.NewIssueLabel(ctx, issue, running, owner))
		assert.Equal(t, "running", quantCodeState(quantCodePage(t, ownerSession, "/user2/repo1/issues/1")))

		failed := &issues_model.Label{RepoID: repo1.ID, Name: "quant-code:failed", Color: "#d73a4a"}
		require.NoError(t, issues_model.NewLabel(ctx, failed))
		require.NoError(t, issues_model.NewIssueLabel(ctx, issue, failed, owner))
		assert.Equal(t, "failed", quantCodeState(quantCodePage(t, ownerSession, "/user2/repo1/issues/1")))

		// detach removes, and a repeated detach is a no-op
		postQuantCodeAssignee(t, ownerSession, "/user2/repo1", issue.ID, bot.ID, "detach")
		postQuantCodeAssignee(t, ownerSession, "/user2/repo1", issue.ID, bot.ID, "detach")
		assigned, err = issues_model.IsUserAssignedToIssue(ctx, issue, bot.ID)
		require.NoError(t, err)
		assert.False(t, assigned)
		assert.Equal(t, 2, unittest.GetCount(t, assigneeComments), "a second detach must not add an assignee comment")
	})

	t.Run("ArchivedRepo", func(t *testing.T) {
		require.NoError(t, repo_model.SetArchiveRepoState(ctx, repo1, true))
		defer func() { require.NoError(t, repo_model.SetArchiveRepoState(ctx, repo1, false)) }()
		assert.Zero(t, quantCodePage(t, ownerSession, "/user2/repo1/issues/1").doc.Find(".quant-code-sidebar").Length())
	})

	t.Run("OrgTeamMembershipIsNotOptIn", func(t *testing.T) {
		// org3/repo3 is covered by team 1 (Owners). Team membership makes the bot an assignee candidate,
		// but only a direct collaboration shows the button.
		repo3 := unittest.AssertExistsAndLoadBean(t, &repo_model.Repository{ID: 3})
		team := unittest.AssertExistsAndLoadBean(t, &organization.Team{ID: 1})
		require.NoError(t, org_service.AddTeamMember(ctx, team, bot))
		assert.False(t, quantCodeHasForm(quantCodePage(t, ownerSession, "/org3/repo3/issues/1")))

		// a read-only direct collaboration is not an opt-in either
		require.NoError(t, repo_service.AddOrUpdateCollaborator(ctx, repo3, bot, perm.AccessModeRead))
		assert.False(t, quantCodeHasForm(quantCodePage(t, ownerSession, "/org3/repo3/issues/1")))

		require.NoError(t, repo_service.AddOrUpdateCollaborator(ctx, repo3, bot, perm.AccessModeWrite))
		assert.True(t, quantCodeHasForm(quantCodePage(t, ownerSession, "/org3/repo3/issues/1")))
	})
}
