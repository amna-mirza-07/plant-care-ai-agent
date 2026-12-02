from flask import Blueprint

from routes.agents import agents_bp
from routes.ai import ai_bp
from routes.alerts import alerts_bp
from routes.auth import auth_bp
from routes.care_actions import care_actions_bp
from routes.dashboard import dashboard_bp
from routes.garden import garden_bp
from routes.health import health_bp
from routes.plants import plants_bp
from routes.sensors import sensors_bp
from routes.simulation import simulation_bp


def register_routes(app) -> None:
    api_bp = Blueprint("api", __name__, url_prefix="/api")
    api_bp.register_blueprint(health_bp)
    api_bp.register_blueprint(auth_bp)
    api_bp.register_blueprint(garden_bp)
    api_bp.register_blueprint(plants_bp)
    api_bp.register_blueprint(sensors_bp)
    api_bp.register_blueprint(dashboard_bp)
    api_bp.register_blueprint(alerts_bp)
    api_bp.register_blueprint(care_actions_bp)
    api_bp.register_blueprint(simulation_bp)
    api_bp.register_blueprint(agents_bp)
    api_bp.register_blueprint(ai_bp)
    app.register_blueprint(api_bp)
