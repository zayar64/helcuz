from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views_auth as auth, views_public as pub, views_organizer as org

public_router = DefaultRouter()
public_router.register("tournaments", pub.PublicTournamentViewSet, basename="public-tournament")

org_router = DefaultRouter()
org_router.register("tournaments", org.OrganizerTournamentViewSet, basename="org-tournament")

urlpatterns = [
  # Auth: the Next.js app swaps credentials for a DRF token.
  path("auth/login/", auth.LoginView.as_view()),
  path("auth/logout/", auth.LogoutView.as_view()),

  path("public/", include(public_router.urls)),
  path("organizer/", include(org_router.urls)),
  path("organizer/tournaments/<slug:slug>/teams/", org.RegisterTeamView.as_view()),
  path("organizer/tournaments/<slug:slug>/teams/<uuid:entry_id>/", org.EntryDeleteView.as_view()),
  path("organizer/tournaments/<slug:slug>/stages/", org.StageListCreateView.as_view()),
  path("organizer/tournaments/<slug:slug>/stages/<int:stage_id>/", org.StageDetailView.as_view()),
  path("organizer/tournaments/<slug:slug>/rules/", org.AdvancementRuleCreateView.as_view()),
  path("organizer/tournaments/<slug:slug>/rules/<int:rule_id>/", org.AdvancementRuleDeleteView.as_view()),
  path("organizer/tournaments/<slug:slug>/matches/", org.OrganizerMatchListView.as_view()),
  path("organizer/tournaments/<slug:slug>/matches/<uuid:match_id>/", org.OrganizerMatchDetailView.as_view()),
  path("organizer/matches/<uuid:match_id>/games/", org.SubmitGameResultView.as_view()),
]
