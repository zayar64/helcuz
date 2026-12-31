from django.contrib.auth import authenticate
from rest_framework import serializers, status
from rest_framework.authtoken.models import Token
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView


class LoginView(APIView):
  """Swap Django credentials for a DRF token the Next.js app stores in a cookie."""

  permission_classes = [AllowAny]
  authentication_classes = []

  def post(self, request):
    username = str(request.data.get("username") or "").strip()
    password = str(request.data.get("password") or "")
    if not username or not password:
      raise serializers.ValidationError("Enter a username and password.")
    user = authenticate(request, username=username, password=password)
    if user is None or not user.is_active:
      raise serializers.ValidationError("Invalid username or password.")
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key})


class LogoutView(APIView):
  """Delete the caller's token so the cookie stops working."""

  def post(self, request):
    if request.user and request.user.is_authenticated:
      Token.objects.filter(user=request.user).delete()
    return Response(status=status.HTTP_204_NO_CONTENT)
