### affiliate-earnings-payout
- attrs: amountInCents:number, completedAt:date, initiatedAt:date, lastFailureReason:string, payoutMethodArgs:any, payoutMethodType:string, status:string
- rels: user(belongsTo:user)

### affiliate-link
- attrs: affiliateName:string, affiliateAvatarUrl:string, slug:string, url:string
- rels: user(belongsTo:user), referrals(hasMany:affiliate-referral)

### affiliate-referral
- attrs: activatedAt:date, status:string, spentAmountInCents:number, withdrawableEarningsAmountInCents:number, withheldEarningsAmountInCents:number
- rels: customer(belongsTo:user), referrer(belongsTo:user), affiliateLink(belongsTo:affiliate-link)

### analytics-event
- attrs: name:string, properties:any
- rels: 

### autofix-request
- attrs: creatorType:string, changedFiles:any, createdAt:date, hintsJson:any, logstreamId:string, logsBase64:string, resultDelayInMilliseconds:number, status:string
- rels: submission(belongsTo:submission), repository(belongsTo:repository)

### badge
- attrs: descriptionMarkdown:string, instructionsMarkdown:string, name:string, priority:number, shortDescription:string, slug:string
- rels: currentUserAwards(hasMany:badge-award)

### badge-award
- attrs: awardedAt:date
- rels: badge(belongsTo:badge), user(belongsTo:user), courseStageCompletion(belongsTo:course-stage-completion)

### buildpack
- attrs: createdAt:date, dockerfileContents:string, isLatest:boolean, languageVersion:string, slug:string, updatedAt:date
- rels: course(belongsTo:course), language(belongsTo:language)

### charge
- attrs: amount:number, amountRefunded:number, createdAt:date, currency:string, receiptUrl:string, status:string
- rels: user(belongsTo:user)

### code-walkthrough
- attrs: conclusionMarkdown:string, descriptionMarkdown:string, hackerNewsUrl:string, introductionMarkdown:string, sections:any, slug:string, title:string, updatedAt:date
- rels: 

### community-course-stage-solution
- attrs: changedFiles:any, highlightedFiles:any, addedLinesCount:number, approvedCommentsCount:number, downvotesCount:number, explanationMarkdown:string, commitSha:string, flakinessCheckStatus:string, githubRepositoryName:string, githubRepositoryIsPrivate:boolean, highlightedLinesCount:number, isPinned:boolean, ratingMean:number, removedLinesCount:number, score:number, scoreReason:string, submittedAt:date, upvotesCount:number, isRestrictedToTeam:boolean
- rels: courseStage(belongsTo:course-stage), language(belongsTo:language), user(belongsTo:user), evaluations(hasMany:community-solution-evaluation), trustedEvaluations(hasMany:trusted-community-solution-evaluation), comments(hasMany:community-course-stage-solution-comment), exports(hasMany:community-solution-export), screencasts(hasMany:course-stage-screencast), verifications(hasMany:community-solution-verification)

### community-course-stage-solution-comment
- attrs: createdAt:date, subtargetLocator:string, updatedAt:date, approvalStatus:string, bodyMarkdown:string, downvotesCount:number, score:number, upvotesCount:number
- rels: language(belongsTo:language), parentComment(belongsTo:community-course-stage-solution-comment), target(belongsTo:community-course-stage-solution), user(belongsTo:user)

### community-solution-evaluation
- attrs: createdAt:date, result:string, logsFileUrl:string, promptFileUrl:string, requiresRegeneration:boolean, updatedAt:date
- rels: communitySolution(belongsTo:community-course-stage-solution), evaluator(belongsTo:community-solution-evaluator)

### community-solution-evaluator
- attrs: context:string, failedEvaluationsCount:number, passedEvaluationsCount:number, promptTemplate:string, slug:string, status:string, unsureEvaluationsCount:number
- rels: course(belongsTo:course), language(belongsTo:language), evaluations(hasMany:community-solution-evaluation), trustedEvaluations(hasMany:trusted-community-solution-evaluation)

### community-solution-export
- attrs: expiresAt:date, githubRepositoryUrl:string, status:string
- rels: communitySolution(belongsTo:community-course-stage-solution)

### community-solution-verification
- attrs: createdAt:date, status:string
- rels: communitySolution(belongsTo:community-course-stage-solution), courseTesterVersion(belongsTo:course-tester-version)

### community-solutions-analysis
- attrs: changedLinesCountDistribution:any, scoredSolutionDownvotesCount:number, scoredSolutionUpvotesCount:number, solutionsCount:number
- rels: courseStage(belongsTo:course-stage), language(belongsTo:language)

### concept
- attrs: blocks:any, descriptionMarkdown:string, slug:string, status:string, title:string, createdAt:date
- rels: author(belongsTo:user), engagements(hasMany:concept-engagement), questions(hasMany:concept-question)

### concept-engagement
- attrs: completedAt:date, currentProgressPercentage:number, lastActivityAt:date, startedAt:date
- rels: concept(belongsTo:concept), user(belongsTo:user)

### concept-group
- attrs: conceptSlugs:any, descriptionMarkdown:string, slug:string, title:string
- rels: author(belongsTo:user), concepts(hasMany:concept)

### concept-question
- attrs: queryMarkdown:string, slug:string, options:any
- rels: concept(belongsTo:concept)

### contest
- attrs: name:string, slug:string, instructionsMarkdown:string, prizeDetailsMarkdown:string, startsAt:date, endsAt:date, type:string
- rels: leaderboard(belongsTo:leaderboard)

### course
- attrs: buildpacksLastSyncedAt:date, completionMessageMarkdown:string, completionPercentage:number, conceptSlugs:any, definitionRepositoryFullName:string, descriptionMarkdown:string, difficulty:string, forumUrl:string, frequentlyAskedQuestions:any, isFreeUntil:date, name:string, releaseStatus:string, sampleExtensionIdeaTitle:string, sampleExtensionIdeaDescription:string, shortDescription:string, shortName:string, slug:string, testerRepositoryFullName:string, visibility:string, testimonials:any
- rels: buildpacks(hasMany:buildpack), definitionUpdates(hasMany:course-definition-update), extensionIdeas(hasMany:course-extension-idea), extensions(hasMany:course-extension), languageConfigurations(hasMany:course-language-configuration), stages(hasMany:course-stage), testerVersions(hasMany:course-tester-version)

### course-definition-update
- attrs: appliedAt:date, definitionFileContentsDiff:string, description:string, lastErrorMessage:string, lastSyncedAt:date, newCommitSha:string, oldCommitSha:string, status:string, summary:string
- rels: course(belongsTo:course), applier(belongsTo:user)

### course-extension
- attrs: descriptionMarkdown:string, name:string, slug:string, position:number
- rels: course(belongsTo:course)

### course-extension-activation
- attrs: activatedAt:date
- rels: extension(belongsTo:course-extension), repository(belongsTo:repository)

### course-extension-idea
- attrs: announcementUrl:string, createdAt:date, descriptionMarkdown:string, developmentStatus:string, isArchived:boolean, name:string, releasedAt:date, slug:string, votesCount:number
- rels: course(belongsTo:course), currentUserVotes(hasMany:course-extension-idea-vote)

### course-extension-idea-vote
- attrs: createdAt:date
- rels: courseExtensionIdea(belongsTo:course-extension-idea), user(belongsTo:user)

### course-idea
- attrs: announcementUrl:string, createdAt:date, descriptionMarkdown:string, developmentStatus:string, isArchived:boolean, name:string, releasedAt:date, slug:string, votesCount:number
- rels: currentUserVotes(hasMany:course-idea-vote)

### course-idea-vote
- attrs: createdAt:date
- rels: courseIdea(belongsTo:course-idea), user(belongsTo:user)

### course-language-configuration
- attrs: alphaTesterUsernames:any, releaseStatus:string
- rels: course(belongsTo:course), language(belongsTo:language)

### course-language-request
- attrs: 
- rels: course(belongsTo:course), language(belongsTo:language), user(belongsTo:user)

### course-leaderboard-entry
- attrs: completedStageSlugs:any, lastAttemptAt:date, status:string
- rels: currentCourseStage(belongsTo:course-stage), language(belongsTo:language), user(belongsTo:user)

### course-participation
- attrs: completedAt:date, lastSubmissionAt:date, completedStageSlugs:any
- rels: course(belongsTo:course), user(belongsTo:user), language(belongsTo:language)

### course-stage
- attrs: conceptSlugs:any, difficulty:string, isPaid:boolean, name:string, descriptionMarkdownTemplate:string, marketingMarkdown:string, position:number, positionWithinCourse:number, positionWithinExtension:number, approvedCommentsCount:number, communitySolutionCounts:any, shortName:string, slug:string, primaryExtensionSlug:string, secondaryExtensionSlugs:any, testerSourceCodeUrl:string
- rels: course(belongsTo:course), communitySolutionsAnalyses(hasMany:community-solutions-analysis), comments(hasMany:course-stage-comment), communitySolutions(hasMany:community-course-stage-solution), participations(hasMany:course-stage-participation), participationAnalyses(hasMany:course-stage-participation-analysis), solutions(hasMany:course-stage-solution), screencasts(hasMany:course-stage-screencast)

### course-stage-comment
- attrs: createdAt:date, updatedAt:date, approvalStatus:string, bodyMarkdown:string, downvotesCount:number, score:number, upvotesCount:number
- rels: language(belongsTo:language), parentComment(belongsTo:course-stage-comment), target(belongsTo:course-stage), user(belongsTo:user)

### course-stage-completion
- attrs: completedAt:date
- rels: courseStage(belongsTo:course-stage), repository(belongsTo:repository), submission(belongsTo:submission), badgeAwards(hasMany:badge-award)

### course-stage-feedback-submission
- attrs: createdAt:date, isAcknowledgedByStaff:boolean, selectedAnswer:string, explanation:string, status:string
- rels: courseStage(belongsTo:course-stage), language(belongsTo:language), repository(belongsTo:repository), user(belongsTo:user)

### course-stage-participation
- attrs: attemptsCount:number, completedAt:date, firstAttemptAt:date, lastAttemptAt:date, status:string
- rels: stage(belongsTo:course-stage), user(belongsTo:user), language(belongsTo:language), repository(belongsTo:repository)

### course-stage-participation-analysis
- attrs: activeParticipationsCount:number, completeParticipationsCount:number, droppedOffAfterAttemptParticipationsCount:number, droppedOffBeforeAttemptParticipationsCount:number, participationsCount:number, attemptToCompletionPercentage:number, attemptPercentage:number, medianAttemptsToCompletion:number
- rels: stage(belongsTo:course-stage)

### course-stage-screencast
- attrs: authorName:string, canonicalUrl:string, publishedAt:date, description:string, durationInSeconds:number, embedHtml:string, sourceIconUrl:string, originalUrl:string, thumbnailUrl:string, title:string
- rels: courseStage(belongsTo:course-stage), language(belongsTo:language), user(belongsTo:user)

### course-stage-solution
- attrs: authorDetails:any, changedFiles:any, hintsJson:any, reviewersDetails:any
- rels: courseStage(belongsTo:course-stage), language(belongsTo:language)

### course-tester-version
- attrs: commitSha:string, createdAt:date, lastActivatedAt:date, isLatest:boolean, isActive:boolean, provisionedTestRunnersCount:number, tagName:string
- rels: course(belongsTo:course), activator(belongsTo:user)

### downvote
- attrs: metadata:any, targetId:string, targetType:string
- rels: user(belongsTo:user)

### email-address
- attrs: value:string
- rels: user(belongsTo:user)

### feature-suggestion
- attrs: featureSlug:string, createdAt:date, dismissedAt:date
- rels: user(belongsTo:user)

### free-usage-grant
- attrs: activatesAt:date, expiresAt:date, sourceType:string
- rels: referralActivation(belongsTo:referral-activation), user(belongsTo:user)

### gift-payment-flow
- attrs: giftMessage:string, pricingPlanId:string, senderEmailAddress:string
- rels: 

### github-app-installation
- attrs: githubConfigureUrl:string, status:string
- rels: user(belongsTo:user)

### github-repository-sync-configuration
- attrs: githubRepositoryId:string, githubRepositoryName:string, lastSyncStatus:string, lastSyncedAt:date
- rels: repository(belongsTo:repository)

### individual-checkout-session
- attrs: extraInvoiceDetailsRequested:boolean, pricingPlanId:string, successUrl:string, cancelUrl:string, url:string
- rels: regionalDiscount(belongsTo:regional-discount), promotionalDiscount(belongsTo:promotional-discount)

### individual-payment-method-update-request
- attrs: url:string
- rels: 

### institution
- attrs: logoUrl:string, longName:string, officialEmailAddressSuffixes:any, shortName:string, slug:string
- rels: 

### institution-membership-grant
- attrs: grantedAt:date, validityInDays:number
- rels: institution(belongsTo:institution), user(belongsTo:user)

### institution-membership-grant-application
- attrs: createdAt:date, normalizedEmailAddress:string, originalEmailAddress:string, rejectionReason:string, status:string
- rels: institution(belongsTo:institution), user(belongsTo:user)

### invoice
- attrs: amountDue:number, createdAt:date, lineItems:any
- rels: 

### language
- attrs: name:string, slug:string, trackStatus:string
- rels: courseConfigurations(hasMany:course-language-configuration), leaderboard(belongsTo:leaderboard), primerConceptGroup(belongsTo:concept-group)

### leaderboard
- attrs: type:string, highestPossibleScore:number
- rels: contest(belongsTo:contest), language(belongsTo:language), entries(hasMany:leaderboard-entry)

### leaderboard-entry
- attrs: isBanned:boolean, score:number, scoreUpdatesCount:number, relatedCourseSlugs:any, relatedLanguageSlugs:any
- rels: affiliateLink(belongsTo:affiliate-link), leaderboard(belongsTo:leaderboard), latestScoreUpdate(belongsTo:leaderboard-score-update), user(belongsTo:user)

### leaderboard-rank-calculation
- attrs: calculatedAt:date, nextRanksWithScores:any, rank:number
- rels: leaderboard(belongsTo:leaderboard), user(belongsTo:user)

### leaderboard-score-update
- attrs: delta:number, description:string, relatedCourseSlugs:any, relatedLanguageSlugs:any, triggeredAt:date
- rels: 

### legacy-membership-purchase
- attrs: 
- rels: 

### membership-gift
- attrs: purchasedAt:date, redeemedAt:date, secretToken:string, senderMessage:string, validityInDays:number
- rels: claimant(belongsTo:user), sender(belongsTo:user)

### membership-purchase
- attrs: 
- rels: 

### onboarding-survey
- attrs: freeFormAnswerForUsagePurpose:string, freeFormAnswerForReferralSource:string, selectedOptionsForUsagePurpose:any, selectedOptionsForReferralSource:any, status:string
- rels: user(belongsTo:user)

### perk
- attrs: slug:string
- rels: 

### promotional-discount
- attrs: createdAt:date, expiresAt:date, percentageOff:number, type:string, usedAt:date
- rels: affiliateReferral(belongsTo:affiliate-referral), user(belongsTo:user)

### referral-activation
- attrs: createdAt:date
- rels: customer(belongsTo:user), referrer(belongsTo:user), referralLink(belongsTo:referral-link)

### referral-link
- attrs: slug:string, url:string
- rels: user(belongsTo:user), activations(hasMany:referral-activation)

### regional-discount
- attrs: percentOff:number, countryName:string
- rels: 

### repository
- attrs: cloneUrl:string, createdAt:date, defaultBranchCommitSha:string, defaultBranchTreeSha:string, expectedActivityFrequency:string, name:string, languageProficiencyLevel:string, progressBannerUrl:string, remindersAreEnabled:boolean, submissionsCount:number
- rels: autofixRequests(hasMany:autofix-request), buildpack(belongsTo:buildpack), course(belongsTo:course), extensionActivations(hasMany:course-extension-activation), courseStageCompletions(hasMany:course-stage-completion), courseStageFeedbackSubmissions(hasMany:course-stage-feedback-submission), githubRepositorySyncConfigurations(hasMany:github-repository-sync-configuration), user(belongsTo:user), language(belongsTo:language), lastSubmission(belongsTo:submission), stageList(belongsTo:repository-stage-list), submissions(hasMany:submission)

### repository-stage-list
- attrs: 
- rels: repository(belongsTo:repository), items(hasMany:repository-stage-list-item)

### repository-stage-list-item
- attrs: completedAt:date, isCurrent:boolean, position:number
- rels: list(belongsTo:repository-stage-list), stage(belongsTo:course-stage)

### session
- attrs: expiresAt:date
- rels: user(belongsTo:user)

### site-feedback-submission
- attrs: explanation:string, pageUrl:string, selectedSentiment:string, source:string, sourceMetadata:any
- rels: user(belongsTo:user)

### slack-integration
- attrs: slackChannelName:string
- rels: team(belongsTo:team)

### solution-comparison
- attrs: result:string, createdAt:date, explanation:string
- rels: firstSolution(belongsTo:community-course-stage-solution), secondSolution(belongsTo:community-course-stage-solution)

### submission
- attrs: changedFiles:any, clientType:string, commitIsEmpty:boolean, commitSha:string, createdAt:date, githubStorageHtmlUrl:string, hasChanges:boolean, flakinessCheckStatus:string, status:string, treeSha:string, userDescription:string
- rels: autofixRequests(hasMany:autofix-request), courseStage(belongsTo:course-stage), communitySolution(belongsTo:community-course-stage-solution), testerVersion(belongsTo:course-tester-version), repository(belongsTo:repository), evaluations(hasMany:submission-evaluation)

### submission-evaluation
- attrs: createdAt:date, logsFileUrl:string
- rels: submission(belongsTo:submission)

### subscription
- attrs: baseValidityInDays:number, cancelAt:date, endedAt:date, rolloverValidityInDays:number, startedAt:date
- rels: source(belongsTo:subscription-source), user(belongsTo:user)

### team
- attrs: committedSeats:number, inviteCode:string, name:string, pricingPlanType:string, slackAppInstallationUrl:string
- rels: slackIntegrations(hasMany:slack-integration), memberships(hasMany:team-membership), paymentMethods(hasMany:team-payment-method), pilots(hasMany:team-pilot), subscriptions(hasMany:team-subscription)

### team-membership
- attrs: createdAt:date, isAdmin:boolean, numberOfStageAttempts:number, lastAttemptAt:date
- rels: user(belongsTo:user), team(belongsTo:team)

### team-payment-flow
- attrs: couponCodeIsValid:boolean, couponCodeIsInvalid:boolean, teamName:string, contactEmailAddress:string, couponCode:string, pricingPlanType:string, numberOfSeats:number, stripeSetupIntentClientSecret:string, stripeSetupIntentId:string, stripeSetupIntentStatus:string, teamSetupUrl:string
- rels: 

### team-payment-method
- attrs: createdAt:date
- rels: creator(belongsTo:user), team(belongsTo:team)

### team-payment-method-update-request
- attrs: url:string
- rels: team(belongsTo:team)

### team-pilot
- attrs: endDate:date, requiresPaymentMethod:boolean
- rels: team(belongsTo:team)

### team-subscription
- attrs: endedAt:date, startedAt:date
- rels: team(belongsTo:team)

### trusted-community-solution-evaluation
- attrs: createdAt:date, result:string
- rels: communitySolution(belongsTo:community-course-stage-solution), evaluator(belongsTo:community-solution-evaluator), creator(belongsTo:user)

### upvote
- attrs: metadata:any, targetId:string, targetType:string
- rels: user(belongsTo:user)

### user
- attrs: authoredCourseSlugs:any, avatarUrl:string, createdAt:date, featureFlags:any, githubName:string, githubUsername:string, hasActiveFreeUsageGrants:boolean, hasAnonymousModeEnabled:boolean, isAdmin:boolean, isAffiliate:boolean, isConceptAuthor:boolean, isStaff:boolean, isVip:boolean, lastFreeUsageGrantExpiresAt:date, name:string, primaryEmailAddress:string, profileDescriptionMarkdown:string, username:string, vipStatusExpiresAt:date
- rels: affiliateLinks(hasMany:affiliate-link), affiliateReferralsAsCustomer(hasMany:affiliate-referral), affiliateReferralsAsReferrer(hasMany:affiliate-referral), badgeAwards(hasMany:badge-award), conceptEngagements(hasMany:concept-engagement), courseLanguageRequests(hasMany:course-language-request), emailAddresses(hasMany:email-address), courseExtensionIdeaVotes(hasMany:course-extension-idea-vote), courseIdeaVotes(hasMany:course-idea-vote), courseParticipations(hasMany:course-participation), featureSuggestions(hasMany:feature-suggestion), githubAppInstallations(hasMany:github-app-installation), institutionMembershipGrantApplications(hasMany:institution-membership-grant-application), institutionMembershipGrants(hasMany:institution-membership-grant), leaderboardRankCalculations(hasMany:leaderboard-rank-calculation), referralActivationsAsCustomer(hasMany:referral-activation), referralActivationsAsReferrer(hasMany:referral-activation), affiliateEarningsPayouts(hasMany:affiliate-earnings-payout), referralLinks(hasMany:referral-link), repositories(hasMany:repository), promotionalDiscounts(hasMany:promotional-discount), subscriptions(hasMany:subscription), teamMemberships(hasMany:team-membership), profileEvents(hasMany:user-profile-event)

### user-profile-event
- attrs: descriptionMarkdown:string, occurredAt:date, type:string
- rels: user(belongsTo:user)

### view
- attrs: metadata:any
- rels: viewer(belongsTo:user), resource(belongsTo:viewable)
