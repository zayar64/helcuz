from django.contrib.auth import authenticate
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView


class LoginView(APIView):
  """Exchange organizer credentials for a DRF token the Next.js app can store."""

  authentication_classes = []
  permission_classes = [AllowAny]
  throttle_classes = [ScopedRateThrottle]
  throttle_scope = "login"

  def post(self, request):
    username = (request.data.get("username") or "").strip()
    password = request.data.get("password") or ""
    user = authenticate(request, username=username, password=password)
    if user is None or not user.is_active:
      return Response(
        {"detail": "Invalid username or password."},
        status=status.HTTP_400_BAD_REQUEST,
      )
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key, "username": user.username})


class LogoutView(APIView):
  """Sign out by discarding the token, so a stolen cookie cannot be replayed."""

  permission_classes = [IsAuthenticated]

  def post(self, request):
    Token.objects.filter(user=request.user).delete()
    return Response(status=status.HTTP_204_NO_CONTENT)
